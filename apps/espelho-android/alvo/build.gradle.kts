plugins {
    id("com.android.application")
}

// Aplicativo de teste que aparece por trás do espelho. Nunca é distribuído: só existe a versão de depuração.
android {
    namespace = "br.com.plantayraiz.espelho.alvo"
    compileSdk = 36
    buildToolsVersion = "36.1.0"
    defaultConfig {
        applicationId = "br.com.plantayraiz.espelho.alvo"
        minSdk = 26
        targetSdk = 36
        versionCode = 1
        versionName = "teste"
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

androidComponents.beforeVariants { it.enable = it.buildType == "debug" }
