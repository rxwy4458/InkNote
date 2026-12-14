package com.xnotes.ui

import org.junit.Test
import org.junit.Assert.*
import org.json.JSONObject
import java.net.UnknownHostException
import java.net.SocketTimeoutException
import javax.net.ssl.SSLHandshakeException
import okhttp3.FormBody

class BaiduLoginTest {
    private fun config() = JSONObject().put("key","testApp").put("secret","testSecret")
    @Test fun requestDeviceWithoutSecret() {
        val oauth=BaiduLogin(config()) { req ->
            assertEquals("/oauth/2.0/device/code",req.url.encodedPath)
            assertEquals("basic,netdisk",req.url.queryParameter("scope"))
            assertEquals("testApp",req.url.queryParameter("client_id"))
            assertEquals("device_code",req.url.queryParameter("response_type"))
            assertFalse(req.url.toString().contains("testSecret"))
            AuthResponse(200,"""{"device_code":"device","user_code":"user"}""")
        }
        assertEquals("user",oauth.device().getString("user_code"))
    }
    @Test fun loginViaBrowserUsesSameRedirectAndNoSecretInAddress() {
        val data=config()
        val oauth=BaiduLogin(data) { req ->
            assertEquals("POST",req.method)
            assertNull(req.url.query)
            val form=req.body as FormBody
            val fields=(0 until form.size).associate { form.name(it) to form.value(it) }
            assertEquals("authorization_code",fields["grant_type"])
            assertEquals("oob",fields["redirect_uri"])
            assertEquals("testCode",fields["code"])
            AuthResponse(200,"""{"access_token":"access","refresh_token":"refresh","expires_in":1800}""")
        }
        assertTrue(oauth.browserUrl().contains("redirect_uri=oob"))
        assertFalse(oauth.browserUrl().contains("testSecret"))
        assertTrue(oauth.token("testCode",browser=true))
        assertEquals("access",data.getString("access_token"))
    }
    @Test fun classifyErrorsWithoutExposingCredentials(){
        val expected=listOf(UnknownHostException("testSecret") to "DNS", SocketTimeoutException("testSecret") to "超时", SSLHandshakeException("testSecret") to "证书")
        for ((problem,hint) in expected) {
            val oauth=BaiduLogin(config()){throw problem}
            val error=runCatching { oauth.device() }.exceptionOrNull() as CloudFailure
            assertTrue(error.detail.contains(hint))
            assertFalse(error.detail.contains("testSecret"))
        }
        val rejected=BaiduLogin(config()){AuthResponse(400,"""{"error":"invalid_client","error_description":"testSecret"}""")}
        val reason=runCatching { rejected.device() }.exceptionOrNull() as CloudFailure
        assertTrue(reason.detail.contains("AppKey"))
        assertFalse(reason.detail.contains("testSecret"))
        assertFalse(reason.retryable)
        val invalid=BaiduLogin(config().put("key","123456789")){error("unexpected request")}
        assertTrue(runCatching { invalid.device() }.exceptionOrNull() is CloudFailure)
    }
    @Test fun pollingAndRefresh() {
        val cfg=config()
        var n=0
        val oauth=BaiduLogin(cfg){req->
            val form=req.body as FormBody
            val fields=(0 until form.size).associate { form.name(it) to form.value(it) }
            assertEquals(if(n==2) "refresh_token" else "device_token",fields["grant_type"])
            when(n++) {
                0 -> AuthResponse(400,"""{"error":"authorization_pending"}""")
                1 -> AuthResponse(200,"""{"access_token":"access","refresh_token":"refresh","expires_in":1800}""")
                else -> AuthResponse(200,"""{"access_token":"next","expires_in":1800}""")
            }
        }
        assertFalse(oauth.token("device"))
        assertTrue(oauth.token("device"))
        assertTrue(oauth.token())
        assertEquals("next",cfg.getString("access_token"))
        assertEquals("refresh",cfg.getString("refresh_token"))
    }
}
