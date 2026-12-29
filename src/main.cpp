#include <Arduino.h>
#include <LovyanGFX.hpp>
#include <esp_partition.h>
#include <driver/dac.h>
#include <esp_timer.h>

class CardDisplay : public lgfx::LGFX_Device {
  lgfx::Bus_SPI bus;
#if defined(LCDWIKI_AMP)
  lgfx::Panel_ILI9342 panel;
#elif defined(PANEL_7789)
  lgfx::Panel_ST7789 panel;
#else
  lgfx::Panel_ILI9341 panel;
#endif
public:
  CardDisplay() {
    auto b = bus.config();
    b.spi_host = SPI2_HOST;
    b.spi_mode = 0;
    b.freq_write = 40000000;
    b.freq_read = 12000000;
    b.spi_3wire = false;
    b.use_lock = true;
    b.pin_sclk = 14;
    b.pin_mosi = 13;
    b.pin_miso = 12;
    b.pin_dc = 2;
    bus.config(b);
    panel.setBus(&bus);
    auto p = panel.config();
    p.pin_cs = 15;
    p.pin_rst = -1;
    p.pin_busy = -1;
    // Use the native dimensions provided by the panel driver.

    p.offset_x = p.offset_y = p.offset_rotation = 0;
    p.readable = false;
#if defined(PANEL_7789)
    p.invert = true;
#else
    p.invert = false;
#endif
    p.rgb_order = false;
    p.bus_shared = false;
    panel.config(p);
    setPanel(&panel);
  }
};

CardDisplay lcd;
constexpr int BACKLIGHT = 21, AMP_ENABLE = 4;
constexpr unsigned SAMPLE_PERIOD_US = 125; // 8000 Hz mono unsigned PCM
constexpr unsigned FRAME_PERIOD_US = 100000; // 10 fps
static uint8_t audio[65536];
static uint8_t jpeg[32768];
static size_t audioLength = 0;
static int64_t audioStart = 0;
static esp_timer_handle_t audioTimer = nullptr;

// Use the same GPIO26 DAC path as a direct beep, rather than I2S channel routing.
static volatile unsigned samples, errors;
static void audioTick(void*) {
  int64_t t = esp_timer_get_time() - audioStart;
  size_t i = t < 0 ? 0 : static_cast<size_t>(t / SAMPLE_PERIOD_US);
  if (dac_output_voltage(DAC_CHANNEL_2, i < audioLength ? audio[i] : 128) != ESP_OK) ++errors;
  if (i < audioLength) ++samples;
}

static void fail(const char* problem) {
  Serial.println(problem);
  lcd.fillScreen(0x0000);
  lcd.setTextSize(2);
  lcd.setTextColor(0xF800);
  lcd.setCursor(8, 80);
  lcd.print(problem);
  while (true) delay(1000);
}


// VCD1 header, voice, sound track, then length-prefixed JPEGs.
struct Header {
  char magic[4];
  uint32_t voice, track, count;
  char title[18], name[14];
} card;
static_assert(sizeof(Header)==48, "Card format");
const esp_partition_t* media;
size_t cursor;
void take(void* dest, size_t n) {
  if (esp_partition_read(media, cursor, dest, n) != ESP_OK) fail("Bad media");
  cursor += n;
}
void caption(const char* s, int y, int scale) {
  int len = strlen(s);
  while (len * 6 * scale > 308) --scale;
  lcd.setTextSize(scale);
  lcd.setCursor((320-len*6*scale)/2,y);
  lcd.print(s);
}
static int64_t startAudio() {
  samples = errors = 0;
  audioStart = esp_timer_get_time();
  if (esp_timer_start_periodic(audioTimer, SAMPLE_PERIOD_US) != ESP_OK)
    fail("Audio timer failed");
  return audioStart;
}

static void stopAudio() {
  esp_timer_stop(audioTimer);
  delay(2);
  Serial.printf("DAC updates=%u/%u errors=%u\n", samples, unsigned(audioLength), errors);
  dac_output_voltage(DAC_CHANNEL_2, 128);
}

static void waitUntil(int64_t deadline) {
  while (esp_timer_get_time() < deadline) delay(1);
}

void setup() {
  Serial.begin(115200);
  pinMode(BACKLIGHT, OUTPUT);
  digitalWrite(BACKLIGHT, HIGH);
#if defined(LCDWIKI_AMP)
  pinMode(AMP_ENABLE, OUTPUT);
  digitalWrite(AMP_ENABLE, HIGH); // Mute until the DAC is centred
#endif
  lcd.init();
#if defined(LCDWIKI_AMP)
  lcd.setRotation(2); // Greeting reads left to right
#else
  lcd.setRotation(1);
#endif

  lcd.fillScreen(0x0000);
  Serial.printf("Display: %d x %d; flash=%u; free heap=%u\n",
      lcd.width(), lcd.height(), ESP.getFlashChipSize(), ESP.getFreeHeap());
  if (lcd.width() != 320 || lcd.height() != 240) fail("Wrong screen size");
  if (dac_output_enable(DAC_CHANNEL_2) != ESP_OK) fail("DAC failed");
  dac_output_voltage(DAC_CHANNEL_2, 128);
#if defined(LCDWIKI_AMP)
  digitalWrite(AMP_ENABLE, LOW);
#endif
  esp_timer_create_args_t args = {};
  args.callback = audioTick;
  args.name = "pcm";
  args.dispatch_method = ESP_TIMER_TASK;
  args.skip_unhandled_events = true;
  if (esp_timer_create(&args, &audioTimer) != ESP_OK) fail("Timer failed");
  media = esp_partition_find_first(ESP_PARTITION_TYPE_DATA, (esp_partition_subtype_t)0x40, "card");
  if (!media) fail("Missing partition");
  take(&card,sizeof(card));
  if (memcmp(card.magic,"VCD1",4) || card.title[17] || card.name[13] ||
      !card.voice || card.voice>sizeof(audio) || !card.count || card.count>80 ||
      card.track!=card.count*800) fail("Install a card");

  // Pink full-screen border doubles as a check that all four edges render.
  lcd.drawRect(0, 0, 320, 240, 0xF81F);
  lcd.drawRect(2, 2, 316, 236, 0xF81F);
  lcd.setTextColor(0xF81F, 0x0000);
  caption(card.title,76,3);
  caption(card.name,130,5);
  take(audio,audioLength=card.voice);
  int64_t intro = startAudio();
  waitUntil(intro + (int64_t)audioLength * SAMPLE_PERIOD_US);
  stopAudio();
  waitUntil(intro + 3500000);
  take(audio,audioLength=card.track);
#if defined(LCDWIKI_AMP)
  lcd.setRotation(6); // Restore the verified video orientation.
  lcd.invertDisplay(true);
#endif
  lcd.fillScreen(0x0000);
}

void loop() {
  cursor = sizeof(card)+card.voice+card.track;
  uint32_t n;
  unsigned frame=0, drawn=0;
  int64_t started=startAudio();
  while (frame<card.count) {
    take(&n,4);
    if (!n || n>sizeof(jpeg)) fail("Bad frame");
    take(jpeg,n);
    int64_t target = started + int64_t(frame++) * FRAME_PERIOD_US;
    waitUntil(target);
    if (esp_timer_get_time() - target < FRAME_PERIOD_US)
    {
      if (!lcd.drawJpg(jpeg, n, 0, 0, 320, 240)) fail("JPEG failed");
      ++drawn;
    }
  }

  waitUntil(started + (int64_t)audioLength * SAMPLE_PERIOD_US);
  stopAudio();
  Serial.printf("Rendered %u/%u frames, %u audio bytes\n", drawn, frame, (unsigned)audioLength);
}
