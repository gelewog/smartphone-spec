import { describe, it, expect } from "vitest";
import { parseFeatureIcons } from '../src/lib/phonedb';

const DETAIL_HTML = `
<html><body>
<a href="#datasheet_item_id39"><img title="Platform" alt="Platform: android" src="icons/32x32/android.gif"></a>
<a href="#datasheet_item_id174"><img title="Audio Output" alt="Audio Output: audio_jack" src="icons/32x32/audio_jack.gif"></a>
<a href="#datasheet_item_id193"><img title="Supported Cellular Bands" alt="Supported Cellular Bands: gsm" src="icons/32x32/gsm.gif"></a>
<a href="#datasheet_item_id194"><img title="Supported Cellular Data Links" alt="Supported Cellular Data Links: gprs" src="icons/32x32/gprs.gif"></a>
<a href="#datasheet_item_id194"><img title="Supported Cellular Data Links" alt="Supported Cellular Data Links: edge" src="icons/32x32/edge.gif"></a>
<a href="#datasheet_item_id194"><img title="Supported Cellular Data Links" alt="Supported Cellular Data Links: umts" src="icons/32x32/umts.gif"></a>
<a href="#datasheet_item_id194"><img title="Supported Cellular Data Links" alt="Supported Cellular Data Links: hspa" src="icons/32x32/hspa.gif"></a>
<a href="#datasheet_item_id194"><img title="Supported Cellular Data Links" alt="Supported Cellular Data Links: hspa_plus" src="icons/32x32/hspa_plus.gif"></a>
<a href="#datasheet_item_id194"><img title="Supported Cellular Data Links" alt="Supported Cellular Data Links: lte" src="icons/32x32/lte.gif"></a>
<a href="#datasheet_item_id194"><img title="Supported Cellular Data Links" alt="Supported Cellular Data Links: lte-a" src="icons/32x32/lte-a.gif"></a>
<a href="#datasheet_item_id227"><img title="Complementary Phone Services" alt="Complementary Phone Services: phone" src="icons/32x32/phone.gif"></a>
<a href="#datasheet_item_id227"><img title="Complementary Phone Services" alt="Complementary Phone Services: vibration" src="icons/32x32/vibration.gif"></a>
<a href="#datasheet_item_id227"><img title="Complementary Phone Services" alt="Complementary Phone Services: speakerphone" src="icons/32x32/speakerphone.gif"></a>
<a href="#datasheet_item_id215"><img title="Dual Cellular Network Operation" alt="Dual Cellular Network Operation" src="icons/32x32/dual_sim.gif"></a>
<a href="#datasheet_item_id262"><img title="Expansion Interfaces" alt="Expansion Interfaces" src="icons/32x32/memory_card.gif"></a>
<a href="#datasheet_item_id265"><img title="USB Services" alt="USB Services: usb_otg" src="icons/32x32/usb_otg.gif"></a>
<a href="#datasheet_item_id266"><img title="USB Connector" alt="USB Connector: usb_c" src="icons/32x32/usb_c.gif"></a>
<a href="#datasheet_item_id282"><img title="Bluetooth" alt="Bluetooth" src="icons/32x32/bluetooth.gif"></a>
<a href="#datasheet_item_id286"><img title="Wireless LAN" alt="Wireless LAN" src="icons/32x32/wlan.gif"></a>
<a href="#datasheet_item_id311"><img title="FM Radio Receiver" alt="FM Radio Receiver" src="icons/32x32/fm.gif"></a>
<a href="#datasheet_item_id335"><img title="Complementary Satellite Services" alt="Complementary Satellite Services" src="icons/32x32/gps.gif"></a>
<a href="#datasheet_item_id337"><img title="Supported GLONASS protocol(s)" alt="Supported GLONASS protocol(s)" src="icons/32x32/glonass.gif"></a>
<a href="#datasheet_item_id341"><img title="Supported BeiDou system (BDS)" alt="Supported BeiDou system (BDS)" src="icons/32x32/bds.gif"></a>
<a href="#datasheet_item_id351"><img title="13.0 MP camera" alt="Number of effective pixels: 13.0 MP camera" src="icons/32x32/cam.gif"></a>
<a href="#datasheet_item_id374"><img title="0.1 MP aux. cam" alt="Aux. Camera Number of Pixels : 0.1 MP aux. cam" src="icons/32x32/cam_dual.gif"></a>
<a href="#datasheet_item_id387"><img title="8.0 MP sec. cam" alt="Secondary Camera Number of pixels: 8.0 MP sec. cam" src="icons/32x32/cam2.gif"></a>
<a href="#datasheet_item_id459"><img title="Built-in compass" alt="Built-in compass" src="icons/32x32/compass.gif"></a>
<a href="#datasheet_item_id460"><img title="Built-in accelerometer" alt="Built-in accelerometer" src="icons/32x32/acc.gif"></a>
<a href="#datasheet_item_id462"><img title="Additional sensors" alt="Additional sensors: fingerprint" src="icons/32x32/fingerprint.gif"></a>
</body></html>
`;

describe('parseFeatureIcons', () => {
  it('mengambil nama fitur dari alt ikon datasheet, bagian setelah ":"', () => {
    const f = parseFeatureIcons(DETAIL_HTML);
    // Sekarang return string[], bukan FeatureEntry[]
    expect(f).toContain('android');
    expect(f).toContain('audio_jack');
    expect(f).toContain('fingerprint');
    expect(f).toContain('gps');
    expect(f).toContain('glonass');
    expect(f).toContain('bds');
    expect(f).toContain('compass');
    expect(f).toContain('acc');
    expect(f).toContain('usb_c');
  });

  it('ikon tanpa ":" diambil dari nama file ikon (mis. dual_sim, memory_card)', () => {
    const f = parseFeatureIcons(DETAIL_HTML);
    expect(f).toContain('dual_sim');
    expect(f).toContain('memory_card');
    expect(f).toContain('bluetooth');
    expect(f).toContain('wlan');
    expect(f).toContain('gsm');
    expect(f).toContain('gprs');
    expect(f).toContain('phone');
    expect(f).toContain('vibration');
    expect(f).toContain('speakerphone');
  });

  it('setiap entry adalah string (tanpa iconUrl)', () => {
    const f = parseFeatureIcons(DETAIL_HTML);
    f.forEach(entry => {
      expect(typeof entry).toBe('string');
    });
  });

  it('menghapus duplikat dan urut sesuai kemunculan', () => {
    const f = parseFeatureIcons(DETAIL_HTML);
    const names = f;
    expect([...new Set(names)]).toEqual(names);
  });

  it('mengembalikan array kosong bila tidak ada ikon datasheet', () => {
    expect(parseFeatureIcons('<html><body>tanpa ikon</body></html>')).toEqual([]);
  });

  it('tidak menyimpan URL ikon eksternal phonedb.net', () => {
    const f = parseFeatureIcons(DETAIL_HTML);
    f.forEach(name => {
      expect(name).not.toContain('phonedb.net');
      expect(name).not.toContain('icons/32x32');
    });
  });
});
