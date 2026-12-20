import { describe, expect, it } from 'vitest';
import { AlertComposer } from '../../src/alerts/alert-composer.js';
import { InvalidAlertSettingError } from '../../src/alerts/invalid-alert-setting.js';
import { Suppressed } from '../../src/alerts/suppressed.js';
import { Timestamp } from '../../src/clock/timestamp.js';
import { AlertKind, alertKindFromEvent } from '../../src/enums/alert-kind.js';
import { Reason } from '../../src/enums/reason.js';
import { InvalidArgumentError } from '../../src/errors.js';
import { BanEscalated } from '../../src/events/ban-escalated.js';
import { IpBanned } from '../../src/events/ip-banned.js';
import { Visitor } from '../../src/inspection/visitor.js';
import { Rule } from '../../src/rules/rule.js';

function later(time: Date, seconds: number): Date {
  return new Date(time.getTime() + seconds * 1000);
}

function escalated(): BanEscalated {
  return new BanEscalated(new Visitor('192.0.2.1'), Reason.SecondlyLimit, 10, Timestamp.at(1_700_000_000));
}

describe('AlertComposer', () => {
  // PHP writes tzdata's abbreviation ("CST" for Asia/Taipei); ICU names
  // the zone "GMT+8" (PORTING.md).
  it('writes an escalated ban', () => {
    const alert = new AlertComposer({ site: 'example.com', timezone: 'Asia/Taipei' }).forBan(escalated());

    expect(alert.kind).toBe(AlertKind.BanEscalated);
    expect(alert.ip).toBe('192.0.2.1');
    expect(alert.subject).toBe('example.com: 192.0.2.1 is now banned for good');
    expect(Object.fromEntries(alert.details)).toEqual({
      'IP address': '192.0.2.1',
      Reason: 'secondly_limit',
      'Requests in a row': '10',
      Expires: 'Never',
      Time: '2023-11-15 06:13:20 GMT+8',
      Site: 'example.com',
    });
    expect([...alert.details.keys()]).toEqual(['IP address', 'Reason', 'Requests in a row', 'Expires', 'Time', 'Site']);
  });

  it('writes temporary and manual bans', () => {
    const composer = new AlertComposer({ timezone: 'UTC' });
    const now = Timestamp.at(1_700_000_000);

    const temporary = composer.forBan(
      new IpBanned(Rule.temporaryDeny('192.0.2.2', Reason.MinutelyLimit, now, later(now, 3600)), false),
    );
    const manual = composer.forBan(new IpBanned(Rule.deny('192.0.2.3', Reason.ManualBan, now), true));

    expect(temporary.kind).toBe(AlertKind.TemporaryBan);
    expect(temporary.subject).toBe('Shieldon: 192.0.2.2 is banned for a while');
    expect([...temporary.details]).toEqual([
      ['IP address', '192.0.2.2'],
      ['Reason', 'minutely_limit'],
      ['Expires', '2023-11-14 23:13:20 UTC'],
      ['Time', '2023-11-14 22:13:20 UTC'],
    ]);
    expect(manual.kind).toBe(AlertKind.ManualBan);
    expect(manual.subject).toBe('Shieldon: 192.0.2.3 was banned by an administrator');
    expect(manual.details.get('Expires')).toBe('Never');
  });

  it('writes the ban of a client that requested a decoy URL', () => {
    const now = Timestamp.at(1_700_000_000);
    const alert = new AlertComposer({ timezone: 'UTC' }).forBan(
      new IpBanned(Rule.deny('192.0.2.4', Reason.Honeypot, now, later(now, 86_400)), false),
    );

    expect(alert.kind).toBe(AlertKind.HoneypotBan);
    expect(alert.subject).toBe('Shieldon: 192.0.2.4 requested a decoy URL and is banned');
    expect(alert.intro).toContain('decoy URLs hidden in your scripts');
    expect([...alert.details]).toEqual([
      ['IP address', '192.0.2.4'],
      ['Reason', 'honeypot'],
      ['Expires', '2023-11-15 22:13:20 UTC'],
      ['Time', '2023-11-14 22:13:20 UTC'],
    ]);
  });

  it('writes the ban of a client that kept probing for paths scanners try', () => {
    const now = Timestamp.at(1_700_000_000);
    const alert = new AlertComposer({ timezone: 'UTC' }).forBan(
      new IpBanned(Rule.deny('192.0.2.5', Reason.ScanProbe, now, later(now, 86_400)), false),
    );

    expect(alert.kind).toBe(AlertKind.ProbeBan);
    expect(alert.subject).toBe('Shieldon: 192.0.2.5 kept probing for paths scanners try and is banned');
    expect(alert.intro).toContain('/.env or /wp-login.php');
    expect(alert.details.get('Reason')).toBe('scan_probe');
  });

  it.each<[AlertKind, number, string]>([
    [AlertKind.BanEscalated, 1, 'Shieldon: 1 more ban made permanent during this period'],
    [AlertKind.BanEscalated, 5, 'Shieldon: 5 more bans made permanent during this period'],
    [AlertKind.TemporaryBan, 2, 'Shieldon: 2 more temporary bans during this period'],
    [AlertKind.ManualBan, 3, 'Shieldon: 3 more manual bans during this period'],
    [AlertKind.HoneypotBan, 1, 'Shieldon: 1 more decoy URL ban during this period'],
    [AlertKind.HoneypotBan, 4, 'Shieldon: 4 more decoy URL bans during this period'],
    [AlertKind.ProbeBan, 1, 'Shieldon: 1 more scanner probe ban during this period'],
    [AlertKind.ProbeBan, 6, 'Shieldon: 6 more scanner probe bans during this period'],
    [AlertKind.StageBan, 2, 'Shieldon: 2 more stage bans during this period'],
  ])('writes the summary of held back alerts (%s, %i)', (kind, count, subject) => {
    const alert = new AlertComposer().summary(
      new Suppressed(kind, count, Timestamp.at(1_700_000_400), Timestamp.at(1_700_001_000)),
    );

    expect(alert.kind).toBe(kind);
    expect(alert.subject).toBe(subject);
    expect(alert.ip).toBeNull();
    expect([...alert.details]).toEqual([
      ['From', '2023-11-14 22:20:00 UTC'],
      ['Until', '2023-11-14 22:30:00 UTC'],
    ]);
  });

  it('refuses an unknown time zone with an alert setting error', () => {
    let thrown: unknown = null;

    try {
      new AlertComposer({ timezone: 'Mars/Olympus_Mons' });
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(InvalidAlertSettingError);
    expect([(thrown as InvalidAlertSettingError).key, (thrown as InvalidAlertSettingError).message]).toEqual([
      'timezone',
      'The alert time zone "Mars/Olympus_Mons" is not a known time zone.',
    ]);
  });

  it('asks a messages closure for the messages once per alert, when it writes one', () => {
    let calls = 0;
    const composer = new AlertComposer({
      site: 'example.com',
      messages: () => {
        calls++;

        return { 'test.subject': ':app：測試' };
      },
    });

    expect(calls).toBe(0);

    const alert = composer.test(Timestamp.at(1_700_000_000));

    expect(calls).toBe(1);
    expect(alert.subject).toBe('example.com：測試');
    expect(alert.intro).toBe(AlertComposer.MESSAGES['test.intro']);

    composer.forBan(escalated());
    expect(calls).toBe(2);

    composer.forBan(new IpBanned(Rule.deny('192.0.2.3', Reason.ManualBan, Timestamp.at(1_700_000_000)), true));
    expect(calls).toBe(3);

    composer.summary(new Suppressed(AlertKind.ManualBan, 2, Timestamp.at(0), Timestamp.at(600)));
    expect(calls).toBe(4);
  });

  it('keeps every detail when a label is taken even with its English one added', () => {
    const alert = new AlertComposer({
      messages: { ip: 'X (Requests in a row)', reason: 'X', attempts: 'X' },
    }).forBan(escalated());

    expect([...alert.details].slice(0, 3)).toEqual([
      ['X (Requests in a row)', '192.0.2.1'],
      ['X', 'secondly_limit'],
      ['X (Requests in a row) (attempts)', '10'],
    ]);
  });

  it('has no summary of nothing', () => {
    expect(
      () => new Suppressed(AlertKind.ManualBan, 0, Timestamp.at(1_700_000_000), Timestamp.at(1_700_000_600)),
    ).toThrow(new InvalidArgumentError('A summary counts at least one alert held back, 0 given.'));
  });

  it('keeps the times of a summary from being changed', () => {
    const suppressed = new Suppressed(AlertKind.ManualBan, 1, Timestamp.at(0), Timestamp.at(600));
    suppressed.from.setTime(5);

    expect(suppressed.from.getTime()).toBe(0);
    expect(suppressed.until.getTime()).toBe(600_000);
    expect(() => new Suppressed(AlertKind.ManualBan, 1.5, Timestamp.at(0), Timestamp.at(600))).toThrow(TypeError);
  });

  it('keeps every detail when two labels are worded the same', () => {
    const alert = new AlertComposer({ site: 'example.com', messages: { from: 'Zeit', until: 'Zeit' } }).summary(
      new Suppressed(AlertKind.ManualBan, 2, Timestamp.at(1_700_000_400), Timestamp.at(1_700_000_600)),
    );

    expect([...alert.details]).toEqual([
      ['Zeit', '2023-11-14 22:20:00 UTC'],
      ['Zeit (Until)', '2023-11-14 22:23:20 UTC'],
      ['Site', 'example.com'],
    ]);
  });

  it('writes a test alert', () => {
    const alert = new AlertComposer({ site: 'example.com' }).test(Timestamp.at(1_700_000_000));

    expect(alert.kind).toBeNull();
    expect(alert.subject).toBe('example.com: test alert');
    expect([...alert.details]).toEqual([
      ['Time', '2023-11-14 22:13:20 UTC'],
      ['Site', 'example.com'],
    ]);
  });

  it.each([
    ['with a name', 'Shop', 'Shop (https://shop.example)', 'Shop: test alert'],
    ['without one', '', 'https://shop.example', 'Shieldon: test alert'],
  ])("adds the site's address to its line, not to the subject (%s)", (_name, site, line, subject) => {
    const alert = new AlertComposer({ site, url: 'https://shop.example' }).test(Timestamp.at(1_700_000_000));

    expect(alert.subject).toBe(subject);
    expect(alert.details.get('Site')).toBe(line);
  });

  it('words the alerts in the messages it is given, keyed as the Laravel translations are', () => {
    const composer = new AlertComposer({
      site: '範例網站',
      timezone: 'Asia/Taipei',
      messages: {
        'subject.ban_escalated': ':app：:ip 已永久封鎖',
        'intro.ban_escalated': ':ip 持續快速送出請求。',
        'summary.ban_escalated': ':app：這段期間另有 :count 次永久封鎖',
        ip: 'IP 位址',
        never: '永不',
        site: '網站',
      },
    });

    const alert = composer.forBan(escalated());
    const one = composer.summary(new Suppressed(AlertKind.BanEscalated, 1, Timestamp.at(0), Timestamp.at(600)));
    const many = composer.summary(new Suppressed(AlertKind.BanEscalated, 3, Timestamp.at(0), Timestamp.at(600)));

    expect(alert.subject).toBe('範例網站：192.0.2.1 已永久封鎖');
    expect(alert.intro).toBe('192.0.2.1 持續快速送出請求。');
    expect([...alert.details]).toEqual([
      ['IP 位址', '192.0.2.1'],
      ['Reason', 'secondly_limit'],
      ['Requests in a row', '10'],
      ['Expires', '永不'],
      ['Time', '2023-11-15 06:13:20 GMT+8'],
      ['網站', '範例網站'],
    ]);
    expect(one.subject).toBe('範例網站：這段期間另有 1 次永久封鎖');
    expect(many.subject).toBe('範例網站：這段期間另有 3 次永久封鎖');
  });

  it("lets the plural rule of the messages' language pick a summary's form", () => {
    const asked: string[] = [];
    const composer = new AlertComposer({
      site: 'Shop',
      timezone: 'UTC',
      messages: {
        'summary.manual_ban': ':app: ещё :count блокировка|:app: ещё :count блокировки|:app: ещё :count блокировок',
      },
      plural: (message, count, key) => {
        asked.push(key);
        const forms = message.split('|');
        const form =
          count % 10 === 1 && count % 100 !== 11
            ? 0
            : count % 10 >= 2 && count % 10 <= 4 && (count % 100 < 10 || count % 100 >= 20)
              ? 1
              : 2;

        return forms[form] ?? '';
      },
    });
    const subject = (count: number): string =>
      composer.summary(new Suppressed(AlertKind.ManualBan, count, Timestamp.at(0), Timestamp.at(600))).subject;

    expect([subject(1), subject(3), subject(5), subject(21)]).toEqual([
      'Shop: ещё 1 блокировка',
      'Shop: ещё 3 блокировки',
      'Shop: ещё 5 блокировок',
      'Shop: ещё 21 блокировка',
    ]);
    expect(asked).toEqual(Array<string>(4).fill('summary.manual_ban'));
  });

  it('replaces each placeholder once, the longest first, as strtr() does', () => {
    const alert = new AlertComposer({ site: ':ip', messages: { 'subject.manual_ban': ':app :ipx :i' } }).forBan(
      new IpBanned(Rule.deny('192.0.2.3', Reason.ManualBan, Timestamp.at(0)), true),
    );

    expect(alert.subject).toBe(':ip 192.0.2.3x :i');
  });

  it('writes the time of a year before 1000 with four digits, as PHP does', () => {
    const alert = new AlertComposer().test(new Date(Date.UTC(999, 0, 2, 3, 4, 5)));

    expect(alert.details.get('Time')).toBe('0999-01-02 03:04:05 UTC');
  });

  it('tells the kind of alert a ban calls for', () => {
    const now = Timestamp.at(1_700_000_000);

    expect(alertKindFromEvent(escalated())).toBe(AlertKind.BanEscalated);
    expect(alertKindFromEvent(new IpBanned(Rule.deny('192.0.2.1', Reason.ManualBan, now), true))).toBe(
      AlertKind.ManualBan,
    );
    expect(
      alertKindFromEvent(
        new IpBanned(Rule.temporaryDeny('192.0.2.1', Reason.SecondlyLimit, now, later(now, 3600)), false),
      ),
    ).toBe(AlertKind.TemporaryBan);
    // A deny an app's stage asked for, with a reason of its own choosing.
    expect(alertKindFromEvent(new IpBanned(Rule.deny('192.0.2.1', Reason.SecondlyLimit, now), false))).toBe(
      AlertKind.StageBan,
    );
    expect(alertKindFromEvent(new IpBanned(Rule.deny('192.0.2.1', Reason.Honeypot, now), false))).toBe(
      AlertKind.HoneypotBan,
    );
    expect(alertKindFromEvent(new IpBanned(Rule.deny('192.0.2.1', Reason.ScanProbe, now), false))).toBe(
      AlertKind.ProbeBan,
    );
    expect(alertKindFromEvent(new IpBanned(Rule.deny('192.0.2.1', Reason.ScanProbe, now), true))).toBe(
      AlertKind.ManualBan,
    );
    // An administrator's ban stays one, whatever reason it carries.
    expect(alertKindFromEvent(new IpBanned(Rule.deny('192.0.2.1', Reason.Honeypot, now), true))).toBe(
      AlertKind.ManualBan,
    );
  });
});
