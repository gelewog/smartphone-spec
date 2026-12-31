import { describe, it, expect } from "vitest";
import { getLucideIcon } from '../src/lib/feature-icons';

describe('getLucideIcon', () => {
  it('android → Android', () => {
    expect(getLucideIcon('android')).toBe('Android');
  });

  it('audio_jack → Headphones', () => {
    expect(getLucideIcon('audio_jack')).toBe('Headphones');
  });

  it('cellular bands semua → Signal', () => {
    expect(getLucideIcon('gsm')).toBe('Signal');
    expect(getLucideIcon('gprs')).toBe('Signal');
    expect(getLucideIcon('edge')).toBe('Signal');
    expect(getLucideIcon('umts')).toBe('Signal');
    expect(getLucideIcon('hspa')).toBe('Signal');
    expect(getLucideIcon('hspa_plus')).toBe('Signal');
    expect(getLucideIcon('lte')).toBe('Signal');
    expect(getLucideIcon('lte-a')).toBe('Signal');
  });

  it('phone services → ikon masing-masing', () => {
    expect(getLucideIcon('phone')).toBe('Phone');
    expect(getLucideIcon('vibration')).toBe('Vibrate');
    expect(getLucideIcon('speakerphone')).toBe('Speaker');
  });

  it('dual_sim → Smartphone', () => {
    expect(getLucideIcon('dual_sim')).toBe('Smartphone');
  });

  it('interfaces → ikon masing-masing', () => {
    expect(getLucideIcon('memory_card')).toBe('SdCard');
    expect(getLucideIcon('usb_otg')).toBe('Usb');
    expect(getLucideIcon('usb_c')).toBe('Usb');
  });

  it('wireless → ikon masing-masing', () => {
    expect(getLucideIcon('bluetooth')).toBe('Bluetooth');
    expect(getLucideIcon('wlan')).toBe('Wifi');
  });

  it('radio & gps → ikon masing-masing', () => {
    expect(getLucideIcon('fm')).toBe('Radio');
    expect(getLucideIcon('gps')).toBe('MapPin');
    expect(getLucideIcon('glonass')).toBe('MapPin');
    expect(getLucideIcon('bds')).toBe('MapPin');
  });

  it('cameras → Camera', () => {
    expect(getLucideIcon('cam')).toBe('Camera');
    expect(getLucideIcon('cam_dual')).toBe('Camera');
    expect(getLucideIcon('cam2')).toBe('Camera');
  });

  it('sensors → ikon masing-masing', () => {
    expect(getLucideIcon('compass')).toBe('Compass');
    expect(getLucideIcon('acc')).toBe('Activity');
    expect(getLucideIcon('fingerprint')).toBe('Fingerprint');
  });

  it('fallback ke Smartphone untuk fitur tanpa mapping', () => {
    expect(getLucideIcon('unknown_feature_xyz')).toBe('Smartphone');
  });

  it('case-insensitive: Android dan android sama', () => {
    expect(getLucideIcon('Android')).toBe(getLucideIcon('android'));
  });

  it('spasi di nama fitur ditangani: USB OTG -> usb_otg', () => {
    expect(getLucideIcon('USB OTG')).toBe('Usb');
  });
});
