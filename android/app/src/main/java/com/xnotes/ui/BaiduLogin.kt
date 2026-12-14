package com.xnotes.ui

import okhttp3.FormBody
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject
import java.io.IOException
import java.io.InterruptedIOException
import java.net.ConnectException
import java.net.NoRouteToHostException
import java.net.SocketException
import java.net.UnknownHostException
import java.util.concurrent.TimeUnit
import javax.net.ssl.SSLException

internal class CloudFailure(val detail: String, val retryable: Boolean=false) : Exception(detail)

internal fun networkProblem(step: String, error: IOException): CloudFailure {
    val problem = when (error) {
        is UnknownHostException -> "无法解析域名，请检查私人 DNS 或切换网络"
        is SSLException -> "安全连接失败，请检查系统时间和网络证书"
        is InterruptedIOException -> "连接超时，请换一个网络再试"
        is NoRouteToHostException, is ConnectException -> "无法连接，请检查墨页的联网权限或换网"
        is SocketException -> "连接被中断，请切换网络后重试"
        else -> "网络读写中断，请重试"
    }
    return CloudFailure("$step · $problem",error !is SSLException)
}

internal data class AuthResponse(val status: Int, val body: String)

internal class BaiduLogin(
    private val cfg: JSONObject,
    private val execute: (Request) -> AuthResponse = ::sendAuth
) {
    private fun url(endpoint: String) = "https://openapi.baidu.com/oauth/2.0/$endpoint".toHttpUrl()
    private val appKey get() = cfg.getString("key").trim()
    private fun common(endpoint: String): HttpUrl.Builder = url(endpoint).newBuilder()
        .addQueryParameter("client_id",appKey)
        .addQueryParameter("scope","basic,netdisk")

    fun browserUrl(): String = common("authorize")
        .addQueryParameter("response_type","code")
        .addQueryParameter("redirect_uri","oob")
        .addQueryParameter("display","mobile").build().toString()

    private fun request(step: String, req: Request): JSONObject {
        val response=try { execute(req) } catch(e: IOException) {
            throw networkProblem("$step · openapi.baidu.com",e)
        } catch(e: SecurityException) {
            throw CloudFailure("$step · 系统禁止墨页联网，请检查应用联网权限")
        }
        val r=runCatching { JSONObject(response.body.trim().removePrefix("\uFEFF")) }.getOrNull()
        val code=r?.optString("error").orEmpty()
        if (step=="等待扫码" && code in listOf("authorization_pending","slow_down")) return requireNotNull(r)
        if (code.isNotBlank() || response.status !in 200..299 || r==null || r.optInt("error_code")!=0) {
            val reason=when (code) {
                "invalid_client","unauthorized_client" -> if (step=="申请设备码") "请核对 AppKey，不能填 AppID 或 SignKey" else "请核对同一应用的 AppKey 和 SecretKey"
                "invalid_scope" -> "请检查百度网盘授权范围"
                "expired_token","expired_device_code","invalid_grant" -> "授权码过期或无效，请重新授权"
                "access_denied","authorization_declined" -> "已取消百度授权"
                "redirect_uri_mismatch","invalid_redirect_uri" -> "请在百度应用的安全设置里添加回调地址 oob"
                "invalid_request" -> "百度拒绝了授权请求，请检查应用设置"
                else -> when {
                    response.status==429 -> "请求频繁，请稍后再试"
                    response.status in 500..599 -> "百度服务暂时不可用"
                    r==null -> "未收到百度授权数据，请检查网络登录页或代理"
                    else -> "授权失败，请检查个人应用状态和凭证"
                }
            }
            val suffix=if ((r?.optInt("error_code") ?: 0)!=0) " · 错误 "+r?.optInt("error_code") else ""
            throw CloudFailure("$step · $reason（HTTP "+response.status+"）"+suffix,response.status in 500..599)
        }
        return r
    }

    fun device(): JSONObject {
        if (appKey.isBlank() || appKey.all { it.isDigit() } || appKey.any { it.isWhitespace() }) {
            throw CloudFailure("请复制百度后台的 AppKey，不要填写数字 AppID")
        }
        val endpoint=common("device/code").addQueryParameter("response_type","device_code").build()
        val r=request("申请设备码",Request.Builder().url(endpoint).build())
        if (r.optString("device_code").isBlank() || r.optString("user_code").isBlank())
            throw CloudFailure("百度没有返回设备码，请改用浏览器授权")
        return r
    }

    fun token(code: String?=null, browser: Boolean=false): Boolean {
        val step=when { code==null -> "更新授权"; browser -> "兑换浏览器授权码"; else -> "等待扫码" }
        val fields=FormBody.Builder().add("client_id",appKey).add("client_secret",cfg.getString("secret"))
        when {
            code==null -> fields.add("grant_type","refresh_token").add("refresh_token",cfg.getString("refresh_token"))
            browser -> fields.add("grant_type","authorization_code").add("code",code.trim()).add("redirect_uri","oob")
            else -> fields.add("grant_type","device_token").add("code",code)
        }
        val r=request(step,Request.Builder().url(url("token")).post(fields.build()).build())
        if (r.optString("error") in listOf("authorization_pending","slow_down")) return false
        if (r.optString("access_token").isBlank()) throw CloudFailure("$step · 百度未返回登录凭证")
        cfg.put("access_token",r.getString("access_token"))
            .put("expires",System.currentTimeMillis()+r.optLong("expires_in",2592000L)*1000)
        if (r.optString("refresh_token").isNotBlank()) cfg.put("refresh_token",r.getString("refresh_token"))
        return true
    }
}

private val authClient by lazy {
    OkHttpClient.Builder().connectTimeout(8,TimeUnit.SECONDS).readTimeout(12,TimeUnit.SECONDS)
        .callTimeout(20,TimeUnit.SECONDS).retryOnConnectionFailure(true)
        .followRedirects(false).followSslRedirects(false).build()
}
private fun sendAuth(request: Request): AuthResponse {
    val req=request.newBuilder().header("Accept","application/json").header("User-Agent","InkNote/1.2.2 (Android)").build()
    return authClient.newCall(req).execute().use { response ->
        val source=response.body?.source() ?: throw IOException()
        if (source.request(262145)) throw CloudFailure("百度授权返回内容过大，请检查网络")
        AuthResponse(response.code,source.readUtf8())
    }
}
