package dev.sveltenative.host

import android.content.Context
import android.os.SystemClock
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.json.JSONArray
import org.junit.Assert.assertEquals
import org.junit.After
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class SvelteAppTest {
    @get:Rule
    val rule = createComposeRule()

    private val context: Context = ApplicationProvider.getApplicationContext()
    private val apps = ArrayList<SvelteApp>()

    @Before
    fun clearStorage() {
        context.getSharedPreferences("dev.sveltenative.storage", Context.MODE_PRIVATE).edit().clear().commit()
    }

    @After
    fun closeApps() {
        rule.runOnUiThread { for (app in apps) app.close() }
    }

    private fun show(source: String) {
        val app = SvelteApp(context, source.toByteArray()).also { it.start() }
        apps += app
        rule.setContent { SvelteScreen(app) }
    }

    private fun awaitText(text: String) {
        rule.waitUntil(TIMEOUT_MS) {
            rule.onAllNodesWithText(text, substring = true).fetchSemanticsNodes().isNotEmpty()
        }
    }

    private fun mountText(expression: String): String =
        "globalThis.__svelteMount = () => { __nativeCommit(JSON.stringify([0, 1, $PROTOCOL, 1, 1, 1, 0, -2, String($expression)])); };"

    @Test
    fun showsABundleThatFailsToLoad() {
        show("this is not JavaScript")
        awaitText("The bundle failed to load.")
    }

    @Test
    fun showsAMountThatFails() {
        show("globalThis.__svelteBundle = { version: \"9.9.9\", protocol: 4 };")
        awaitText("The app failed to mount.")
        awaitText("didn't define __svelteMount")
    }

    @Test
    fun showsAnErrorWhenNoRootArrivesWithinTwoSeconds() {
        show("globalThis.__svelteBundle = { version: \"9.9.9\", protocol: 4 }; globalThis.__svelteMount = () => {};")
        awaitText("No root arrived within two seconds")
        awaitText("Svelte Native 9.9.9, protocol 4")
    }

    @Test
    fun stopsAfterASecondMalformedBatch() {
        show("globalThis.__svelteMount = () => __nativeCommit(\"[99]\");")
        awaitText("malformed batch again")
    }

    @Test
    fun remountsOnceAfterAMalformedBatchAndRecovers() {
        show(
            "const runs = Number(JSON.parse(__nativeStorageLoad()).runs ?? 0);" +
                "__nativeStorageSave(JSON.stringify({ runs: String(runs + 1) }));" +
                "if (runs === 0) globalThis.__svelteMount = () => __nativeCommit(\"[7, \\\"x\\\", 4, 1, 5, 1]\");" +
                "else " + mountText("\"Remounted on run \" + (runs + 1)"),
        )
        awaitText("Remounted on run 2")
    }

    @Test
    fun checksTheArgumentsOfHostFunctions() {
        show("let name; try { __nativeCommit(1); } catch (error) { name = error.name; }" + mountText("name"))
        awaitText("TypeError")
    }

    @Test
    fun runsMicrotasksAndGivesEachLoopIterationItsOwnBinding() {
        show(
            "const readers = []; for (let index = 0; index < 3; index++) readers.push(() => index);" +
                "let result = \"pending\"; Promise.resolve().then(() => Promise.resolve().then(() => { result = readers.map((read) => read()).join(\",\"); }));" +
                "globalThis.__svelteMount = () => Promise.resolve().then(() => { " +
                mountText("result").removePrefix("globalThis.__svelteMount = () => { ").removeSuffix(" };") +
                " });",
        )
        awaitText("0,1,2")
    }

    @Test
    fun reportsUncaughtErrorsAndKeepsRunning() {
        show("setTimeout(() => { throw new Error(\"Thrown from a timer\"); }, 0);" + mountText("\"Still running\""))
        awaitText("Still running")
        awaitText("Thrown from a timer")
    }

    @Test
    fun closesWithTimersPending() {
        show("setInterval(() => {}, 1); setTimeout(() => {}, 50);" + mountText("\"Ticking\""))
        awaitText("Ticking")
        rule.runOnUiThread { apps.single().close() }
        SystemClock.sleep(CLOSED_WAIT_MS)
    }

    @Test
    fun answersEveryIntlApi() {
        val cases = InstrumentationRegistry.getInstrumentation().context.assets.open("intl-cases.json")
            .bufferedReader().use { JSONArray(it.readText()) }
        val expressions = (0 until cases.length()).map { cases.getJSONArray(it).getString(0) }
        val expected = (0 until cases.length()).map { cases.getJSONArray(it).getString(1) }
        val answers = expressions.joinToString(",") { "() => ($it)" }
        show(
            "const answers = [$answers].map((answer) => { try { return String(answer()); } catch (error) { return \"throws \" + error.name; } });" +
                mountText("[\"Intl answers\", ...answers].join(\"\\n\")"),
        )
        awaitText("Intl answers")
        val text = rule.onAllNodesWithText("Intl answers", substring = true).fetchSemanticsNodes().single()
            .config[SemanticsProperties.Text].joinToString("") { it.text }
        val actual = text.split("\n").drop(1).map { it.replace('\u202F', ' ') }
        assertEquals(expected.map { it.replace('\u202F', ' ') }, actual)
    }

    @Test
    fun runsTheTeardownChainOfALongListWithBindThisOnEveryRow() {
        show(
            "let depth = 0; let outcome;" +
                "try { let teardown = () => {};" +
                "for (let row = 0; row < 30000; row++) { const original = teardown; teardown = () => { depth++; original(); }; }" +
                "teardown(); outcome = String(depth); } catch (error) { outcome = error.name + \" at \" + depth; }" +
                mountText("\"Teardown depth \" + outcome"),
        )
        awaitText("Teardown depth 30000")
    }

    private companion object {
        const val TIMEOUT_MS = 10_000L
        const val CLOSED_WAIT_MS = 500L
    }
}
