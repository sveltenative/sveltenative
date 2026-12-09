package dev.sveltenative.counter

import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.By
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.Until
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class CounterTest {
  private val device = UiDevice.getInstance(InstrumentationRegistry.getInstrumentation())

  private fun waitFor(description: String) =
    assertTrue("\"$description\" never appeared", device.wait(Until.hasObject(By.desc(description)), TIMEOUT))

  @Test
  fun countsUpAndResets() {
    ActivityScenario.launch(MainActivity::class.java).use {
      waitFor("Counter")
      waitFor("0")
      val plus = device.findObject(By.clazz("android.widget.Button").desc("+"))
      assertNotNull(plus)
      plus.click()
      waitFor("1")
      plus.click()
      waitFor("2")
      device.findObject(By.clazz("android.widget.Button").desc("Reset")).click()
      waitFor("0")
    }
  }

  private companion object {
    const val TIMEOUT = 5_000L
  }
}
