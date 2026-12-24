pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}
rootProject.name = "espelho-android"
include(":app")
// Tela de teste sem dados pessoais, usada por supabase/tests/phone-mirror/android.test.mjs.
include(":alvo")
