import { describe, expect, it } from 'vitest';
import { Alert } from '../../src/alerts/alert.js';
import { AlertChannels } from '../../src/alerts/alert-channels.js';
import { AlertComposer } from '../../src/alerts/alert-composer.js';
import { AlertKind } from '../../src/enums/alert-kind.js';
import { ReadonlyMapView } from '../../src/support/readonly-map.js';
import { RecordingSender } from '../fakes/recording-sender.js';

describe('Alert', () => {
  it('writes itself as plain text, details one per line', () => {
    const alert = new Alert(
      AlertKind.ManualBan,
      'Subject',
      'Intro.',
      { 'IP address': '192.0.2.1', Reason: 'manual_ban' },
      '192.0.2.1',
    );

    expect(alert.text()).toBe('Subject\nIntro.\nIP address: 192.0.2.1\nReason: manual_ban');
    expect(new Alert(null, 'S', 'I').text()).toBe('S\nI');
  });

  it('keeps the details in the order of a Map, integer-like labels too, and cannot be changed', () => {
    const alert = new Alert(
      null,
      'S',
      'I',
      new Map([
        ['b', '1'],
        ['2', '2'],
      ]),
    );

    expect(alert.detailLines()).toEqual(['b: 1', '2: 2']);
    expect(Object.isFrozen(alert)).toBe(true);
    expect('set' in alert.details).toBe(false);
  });

  it("rebuilds an alert from another alert's details, keeping every detail line", () => {
    const original = new AlertComposer().test(new Date(0));
    const rebuilt = new Alert(original.kind, 'X', original.intro, original.details, original.ip);

    expect(original.details.size).toBeGreaterThan(0);
    expect(rebuilt.detailLines()).toEqual(original.detailLines());
    expect(rebuilt.text()).toBe(['X', original.intro, ...original.detailLines()].join('\n'));
  });

  it('reads a plain object with an "entries" key as a record, not as a map', () => {
    expect(new Alert(null, 'S', 'I', { entries: 'x' }).detailLines()).toEqual(['entries: x']);
  });
});

describe('AlertChannels from a read-only map', () => {
  it('keeps every channel of a ReadonlyMapView, through the constructor and build()', async () => {
    const sender = new RecordingSender();
    const channels = new AlertChannels(new ReadonlyMapView([['test', sender]]));
    const built = AlertChannels.build(new ReadonlyMapView([['built', () => sender]]));

    expect(channels.names()).toEqual(['test']);
    expect(built.names()).toEqual(['built']);

    await channels.send(new Alert(null, 'S', 'I'));
    expect(sender.subjects()).toEqual(['S']);
  });
});
