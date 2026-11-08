/*
  Table call button, for an ESP32 board and one push button.

  Press the button: the board wakes, joins the Wi-Fi, opens the branch's call link for this table
  on the Backend (Cloudflare, over https), blinks the LED once if it was taken (five fast blinks if not) and goes back to deep sleep.

  Wiring: the button between GPIO 4 and GND. The LED is the board's own on GPIO 2.

  NOT TESTED ON HARDWARE. It is a starting point written against the standard ESP32 Arduino core:
  try it on one board, on the real Wi-Fi, before fitting any to tables.
*/
#include <WiFi.h>
#include <HTTPClient.h>
#include <WiFiClientSecure.h>
#include <esp_sleep.h>

// ---- change these for your café -------------------------------------------------------------
const char* WIFI_SSID = "YOUR_WIFI_NAME";
const char* WIFI_PASS = "YOUR_WIFI_PASSWORD";
const char* BACKEND_URL = "https://YOUR_DOMAIN";  // PUBLIC_URL of the Backend (Backend/wrangler.jsonc)
const char* BRANCH = "YOUR_BRANCH_ID";            // the branch id, e.g. khalda
const char* TABLE = "05";                         // this button's table, as on its NFC sticker
const char* CALL_KEY = "YOUR_BRANCH_CALL_KEY";    // the branch's key: Admin -> Branch setup -> Devices, or Staff -> Devices
// ----------------------------------------------------------------------------------------------

const gpio_num_t BUTTON_PIN = GPIO_NUM_4;  // must be an RTC pin to wake the board from deep sleep
const int LED_PIN = 2;
const unsigned long WIFI_TIMEOUT_MS = 8000;
const int HTTP_TIMEOUT_MS = 5000;

void blink(int times, int ms) {
  for (int i = 0; i < times; i++) {
    digitalWrite(LED_PIN, HIGH);
    delay(ms);
    digitalWrite(LED_PIN, LOW);
    delay(ms);
  }
}

// true when the system answered 200, which means the waiter has been called or was already called
bool callWaiter() {
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  unsigned long started = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - started < WIFI_TIMEOUT_MS) delay(100);
  if (WiFi.status() != WL_CONNECTED) return false;

  // the link is https; the board does not check the certificate, which is enough for a doorbell
  WiFiClientSecure tls;
  tls.setInsecure();
  HTTPClient http;
  String url = String(BACKEND_URL) + "/api/call?b=" + BRANCH + "&table=" + TABLE + "&key=" + CALL_KEY;
  http.begin(tls, url);
  http.setTimeout(HTTP_TIMEOUT_MS);
  int code = http.GET();
  http.end();
  return code == 200;
}

void setup() {
  pinMode(LED_PIN, OUTPUT);
  pinMode(BUTTON_PIN, INPUT_PULLUP);

  if (esp_sleep_get_wakeup_cause() == ESP_SLEEP_WAKEUP_EXT0) {
    // woken by a press
    if (callWaiter()) blink(1, 600);
    else blink(5, 120);
  } else {
    // just powered on or reset: show that it is alive, but do not call anyone
    blink(2, 200);
  }

  WiFi.disconnect(true);
  // a button still held down would wake the board again at once, so wait for it to be let go
  while (digitalRead(BUTTON_PIN) == LOW) delay(20);
  delay(300);

  esp_sleep_enable_ext0_wakeup(BUTTON_PIN, 0);  // wake when the pin is pulled to ground
  esp_deep_sleep_start();
}

void loop() {}
