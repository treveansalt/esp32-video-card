# Ultimate RickRoll CYD ESP32 setup & ESP32 CYD Speech and Video message

[Set up a RickRoll](https://aisalot.com/ultimate-rickroll/) · [Create a speech and video message](https://aisalot.com/esp32-cyd-message/)

Turn an LCDWIKI E32R28T into a standalone greeting card. Power it on to see two lines of text and hear the greeting once. After at least 3.5 seconds, it loops your video with sound. Press EN to start over. No runtime Wi-Fi, SD card or computer required.

[Watch the Rickroll demo on a real board](https://aisalot.com/ultimate-rickroll/#demo) · [USB installation guide](https://aisalot.com/esp32-cyd-message/#install)

## What is a CYD?

[Cheap Yellow Display](https://github.com/witnessmenow/ESP32-Cheap-Yellow-Display/blob/main/cyd.md) is the nickname for the ESP32-2432S028, an inexpensive ESP32 board with a 2.8-inch touchscreen. This project targets the similar LCDWIKI E32R28T pictured below. Verify the model before flashing, since similar-looking boards can use different wiring.

![LCDWIKI E32R28T with USB power and external speaker](docs/cyd.jpg)

[Board used in this guide and testing on Amazon UK](https://www.amazon.co.uk/dp/B0H6LPQCNN)

## Make a card

1. Use desktop Chrome or Edge and a USB data cable. Connect a compatible speaker to the board's speaker connector. Confirm you have the **classic ESP32, 4 MB, LCDWIKI E32R28T**. Other displays and pin layouts may need firmware changes.
2. Enter a message (17 characters) and a recipient (13 characters). Use printable ASCII. The firmware centres each line and reduces the type size to fit. The preview approximates the device font.
3. Choose **Preview greeting**. The page uses [meSpeak](https://www.npmjs.com/package/mespeak) to synthesise English speech locally. Two or three capital letters like RJ are read separately. For a personal voice or different pronunciation, record a voice memo on your phone and select the recording instead. Keep it under eight seconds. An uploaded recording replaces speech synthesis. Preview again after edits.
4. The RickRoll page includes a 7.6-second clip with sound by default. To replace it, open **Use a different video instead**. On the personal message page, pick a short video you have permission to use. A seekable H.264 MP4 with AAC audio is recommended. Use a 4:3 composition and keep faces near the centre. The editor takes up to eight seconds from the start, cropping the sides or top and bottom to fill 320 × 240. Files over 64 MB are rejected. Some WebM files lack usable timing information. Export as MP4 if conversion fails.
5. Select **Generate install files**. Check the preview and listen. If audio decoding fails, the page asks before making a silent clip.
6. **Back up first. Flashing replaces your existing program and media.** Close any serial monitor. Click **Connect & install via USB**, select the board's USB serial port, then follow the prompts. The browser requires a user selection. Keep power connected. Press EN if playback does not start after installation.

### Backup and manual installation

With [esptool 5](https://github.com/espressif/esptool) installed, replace PORT with your port, for example COM8 or /dev/ttyUSB0. Keep backups private. They may contain credentials.

```sh
python -m esptool --port PORT flash-id
python -m esptool --port PORT read-flash 0 0x400000 before.bin
```

The download button creates a complete 4 MiB image including personal media. **Writing it at offset zero overwrites the entire flash, including saved settings.** Only use it on the intended board.

```sh
python -m esptool --chip esp32 --port PORT --baud 460800 write-flash 0x0 video-card.bin
```

To restore the same board, substitute its own before.bin. The website's USB installer instead provides four individual flash regions. Treat existing data as expendable either way.

## How the site works

The browser decodes video with an HTML video element, takes JPEG snapshots with Canvas at 10 fps and converts sound to unsigned 8-bit 8 kHz mono using Web Audio. It combines the result with precompiled firmware and offers a local download or [ESP Web Tools](https://esphome.github.io/esp-web-tools/) installation. No per-user compilation or backend is needed. The editor does not send the greeting or media to a server. The page loads code and voice assets from jsDelivr and unpkg, so an internet connection is needed and those services receive ordinary web requests. Use trusted deployments. Closing the tab discards the generated object URLs.

| Offset | Contents |
| --- | --- |
| 0x1000 | ESP32 bootloader |
| 0x8000 | Partition table |
| 0x10000 | Factory application |
| 0x190000 | 0x270000-byte card partition |

The card starts with ASCII VCD1, followed by three little-endian uint32 values (voice byte count, soundtrack byte count, frame count). Two zero-padded ASCII fields of 18 and 14 bytes complete the 48-byte header. The voice comes first, then exactly 800 soundtrack bytes per frame, then each baseline JPEG prefixed by its uint32 length. The editor caps each JPEG at 30,000 bytes. The firmware reads one frame at a time and schedules it against the DAC playback clock. This format replaces the original LittleFS layout. Always pair the editor with its matching firmware.

## Rebuild or customise

Use **Use this template** on GitHub to make a copy. Update the links in this README and both page directories under docs/. To host your own editor, select Settings → Pages → Deploy from a branch → main → /docs. No server secrets are needed.

Install PlatformIO Core, Python 3 and run these commands at the repository root.

```sh
pio run -e lcdwiki
python publish_firmware.py
python -m http.server 8000 --bind 127.0.0.1 --directory docs
```

Open http://127.0.0.1:8000/ and test with a disposable card. Commit the three regenerated files in docs/firmware alongside any firmware changes. Editing the page alone requires no firmware build. The firmware expects a card partition with valid media. A plain PlatformIO upload does not create one.

## Display and sound troubleshooting

- **Missing port** — try a data cable, check the CH340 driver and close other serial apps. For connection trouble, hold BOOT, tap EN and release BOOT once connected.
- **Unexpected colours or orientation** — this particular unit needed LovyanGFX's ILI9342 profile with rotation 2 for text, then rotation 6 and inversion enabled for video. These settings came from testing the original card on one board. Revisions differ. Try a clip with readable lettering and colour bars before changing either stage in src/main.cpp.
- **Wiring** — SPI clock 14, MOSI 13, MISO 12, CS 15, DC 2, backlight 21. GPIO26 feeds DAC2 and GPIO4 enables the amplifier when low. Check the speaker connection and preview the source audio.
- **Interrupted install or “Install a card”** — regenerate and reinstall the whole card. Use the serial monitor at 115200 baud to check dimensions, frame totals and DAC errors. A missing core dump partition warning is expected with this layout.
- **Performance** — if frames drop, try a lower-detail clip. The audio timer can miss occasional samples. Preview with an actual board before gifting.

## Scope and rights

The original fixed-media card was tested on hardware. The reusable version changes storage, rendering and voice generation. Verify the complete USB installation on your own board. The device demo and stills are separate from the RickRoll preset. Only the prank page uses the preset, unless you supply a replacement. The preset contains the soundtrack followed by 76 length-prefixed JPEGs. Third-party media rights remain with their respective owners.

No project licence has been granted yet. GitHub's template control allows making a repository copy. Ask the author for permission before redistributing or modifying the code beyond rights already granted. Dependencies retain their own terms. See [third-party notes](THIRD_PARTY.md).


