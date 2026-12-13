import java.io.File
import java.util.zip.GZIPInputStream
import java.security.MessageDigest
import java.security.DigestInputStream

pluginManagement {
    repositories {
        google {
            content {
                includeGroupByRegex("com\\.android.*")
                includeGroupByRegex("com\\.google.*")
                includeGroupByRegex("androidx.*")
            }
        }
        maven {
            url = uri("https://maven-central.storage-download.googleapis.com/maven2/")
        }
        gradlePluginPortal()
        mavenCentral()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        maven {
            url = uri("https://maven-central.storage-download.googleapis.com/maven2/")
        }
        mavenCentral()
    }
}

rootProject.name = "GoodNotesX"
include(":app")

// Large generated parsers and JNI binaries are stored as gzip files in this checkout.
// Restore missing files only. A locally rebuilt binary or modified grammar is kept.
val packedFiles = mapOf(
    "app/src/main/cpp/grammars/bash/parser.c" to "b9cff39a81cf3e6e06f2dc8d9610f49bb947bea08c54aaf880955e40e0e9c3d5",
    "app/src/main/cpp/grammars/cpp/parser.c" to "2a35a43b4af6c9f7b69624ac00c2c50808912591450dc79c05dea03ac1bae814",
    "app/src/main/cpp/grammars/kotlin/parser.c" to "54104a7ef1555c265b746c790e0f8bb953cc17806e9df0c3af82f7f62c06a70a",
    "app/src/main/cpp/grammars/php/parser.c" to "6f1259d638937df4a9fbf61f8f67608f68d182c35c9d3657562446502d60b797",
    "app/src/main/cpp/grammars/rust/parser.c" to "9602518f9e57919910bf0e777e52f6bfc9325d4c182e998bdb4efd5682b76e4a",
    "app/src/main/cpp/grammars/typescript/parser.c" to "74fe453edd70f4eae9af0a1050cbd7943d8971d59165b6aaebbaa0a0b716d1aa",
    "app/src/main/jniLibs/arm64-v8a/libxnotests.so" to "f6ee155b94b02ebdd62914e761a44afe42ba2ed19aa525044d5515aaab52e9db",
    "app/src/main/jniLibs/armeabi-v7a/libxnotests.so" to "b988826cded3d3e49e89b6d194c026928a108f3b01401c406efccc5b7b496582",
    "app/src/main/jniLibs/x86_64/libxnotests.so" to "986e90bc5c95772eb43a5e050fd3dd3cf38bd54e869a76d84a7db8e353c411c7",
)
for ((relative, expected) in packedFiles) {
    val target = rootDir.resolve(relative)
    if (target.exists()) continue
    val packed = rootDir.resolve("gradle/native/$relative.gz")
    target.parentFile.mkdirs()
    val tmp = File.createTempFile("native-", ".tmp", target.parentFile)
    try {
        val digest = MessageDigest.getInstance("SHA-256")
        GZIPInputStream(packed.inputStream().buffered()).use { raw ->
            DigestInputStream(raw, digest).use { input ->
                tmp.outputStream().buffered().use { out -> input.copyTo(out) }
            }
        }
        val actual = digest.digest().joinToString("") { "%02x".format(it) }
        check(actual == expected) { "Invalid compressed asset: $relative" }
        check(tmp.renameTo(target) || target.exists()) { "Cannot restore $relative" }
    } finally {
        tmp.delete()
    }
}
