import { describe, expect, it } from 'vitest';
import { RequestPath } from '../../src/http/request-path.js';
import { DefaultCatalogue } from '../../src/probes/default-catalogue.js';
import { InvalidProbePatternError } from '../../src/probes/invalid-probe-pattern.js';
import { ProbeCatalogue, type ProbeGroups } from '../../src/probes/probe-catalogue.js';
import { ProbeMatch } from '../../src/probes/probe-match.js';

function probeAt(catalogue: ProbeCatalogue, raw: string): ProbeMatch | null {
  return catalogue.find(RequestPath.normalize(raw));
}

function many(count: number, make: (n: number) => string): string[] {
  return Array.from({ length: count }, (_, i) => make(i + 1));
}

describe('ProbeCatalogue', () => {
  it('finds the group and the pattern of a path, and the exception that lets it through', () => {
    const catalogue = new ProbeCatalogue(
      { custom: ['/old-admin/'], dotfiles: ['**/.env', '**/.git/'], wordpress: ['**/wp-login.php'] },
      ['/blog/wp-login.php'],
    );

    expect(catalogue.find('/api/.env')).toEqual(new ProbeMatch('/api/.env', 'dotfiles', '**/.env'));
    expect(catalogue.find('/old-admin/users')).toEqual(new ProbeMatch('/old-admin/users', 'custom', '/old-admin/'));
    expect(catalogue.find('/blog/wp-login.php')).toEqual(
      new ProbeMatch('/blog/wp-login.php', 'wordpress', '**/wp-login.php', '/blog/wp-login.php'),
    );
    expect(catalogue.find('/blog/wp-login.php')?.isProbe()).toBe(false);
    expect(catalogue.isProbe('/blog/wp-login.php')).toBe(false);
    expect(catalogue.isProbe('/wp-login.php')).toBe(true);
    expect(catalogue.find('/')).toBeNull();
    expect(catalogue.find('/about')).toBeNull();
    expect(catalogue.count()).toBe(4);
  });

  it('tries the groups in their order, so the first that matches names the path', () => {
    const catalogue = new ProbeCatalogue({ first: ['/*.php'], second: ['/info.php'] });

    expect(catalogue.find('/info.php')?.group).toBe('first');
    // A Map keeps its order too.
    expect(
      new ProbeCatalogue(
        new Map([
          ['second', ['/info.php']],
          ['first', ['/*.php']],
        ]),
      ).find('/info.php')?.group,
    ).toBe('second');
  });

  it.each([
    '/.env',
    '/%2eenv',
    '/%2Eenv',
    '//.env',
    '/./.env',
    '/x/../.env',
    '/.ENV',
    '/.env.',
    '/.env%20',
    '/.env..',
    '/.env%00.txt',
    '/x\\..\\.env',
    '/.env/',
  ])('reads every spelling of a probe as the probe (%s)', (raw) => {
    const catalogue = new ProbeCatalogue({ dotfiles: ['**/.env'] });

    expect(probeAt(catalogue, raw)?.path).toBe('/.env');
  });

  it.each([
    '/',
    '/robots.txt',
    '/favicon.ico',
    '/sitemap.xml',
    '/ads.txt',
    '/manifest.json',
    '/apple-touch-icon.png',
    '/.well-known/security.txt',
    '/.well-known/acme-challenge/abc',
    '/.well-known/appspecific/com.chrome.devtools.json',
    '/login',
    '/admin',
    '/admin/users',
    '/dashboard',
    '/api/users',
    '/api/v1/orders',
    '/blog/how-to-use-dotenv',
    '/docs/environment',
    '/wp-content/uploads/2019/05/photo.jpg',
    '/shop/backup-plans',
    '/settings',
    '/config',
    '/assets/app.js',
    '/build/assets/app-4f3a.css',
    '/storage/avatars/a.png',
    '/livewire/update',
    '/sanctum/csrf-cookie',
    '/up',
    '/shieldon',
    '/shieldon/challenge',
    '/index.php',
    '/downloads/report.zip',
    '/files/archive.tar.gz',
    // Ordinary words a site may use below its root.
    '/settings/backups',
    '/account/backup',
    '/tools/adminer',
    '/team/pma',
    '/products/actuator',
    '/docs/horizon',
  ])('takes no legitimate path for a probe (%s)', (raw) => {
    expect(probeAt(new ProbeCatalogue(DefaultCatalogue.groups()), raw)).toBeNull();
  });

  it.each([
    ['/.env', 'dotfiles'],
    ['/laravel/.env.production', 'dotfiles'],
    ['/.git/config', 'dotfiles'],
    ['/.aws/credentials', 'dotfiles'],
    ['/.DS_Store', 'dotfiles'],
    ['/.svn/entries', 'dotfiles'],
    ['/.htpasswd', 'dotfiles'],
    ['/wp-login.php', 'wordpress'],
    ['/blog/xmlrpc.php', 'wordpress'],
    ['/wp-admin/setup-config.php', 'wordpress'],
    ['/wp-config.php.bak', 'wordpress'],
    ['/wp-includes/wlwmanifest.xml', 'wordpress'],
    ['/wp-content/plugins/revslider/x', 'wordpress'],
    ['/phpMyAdmin/index.php', 'db_admin'],
    ['/pma/', 'db_admin'],
    ['/adminer-4.8.1.php', 'db_admin'],
    ['/phpinfo.php', 'server_info'],
    ['/info.php', 'server_info'],
    ['/server-status', 'server_info'],
    ['/core/install.php', 'cms'],
    ['/administrator/manifests/files/joomla.xml', 'cms'],
    ['/app/etc/env.php', 'cms'],
    ['/_ignition/execute-solution', 'frameworks'],
    ['/telescope/requests', 'frameworks'],
    ['/actuator/env', 'frameworks'],
    ['/vendor/phpunit/phpunit/src/Util/PHP/eval-stdin.php', 'frameworks'],
    ['/lib/phpunit/src/Util/PHP/eval-stdin.php', 'frameworks'],
    ['/config.json', 'config_files'],
    ['/config.php.bak', 'config_files'],
    ['/web.config', 'config_files'],
    ['/docker-compose.yml', 'config_files'],
    ['/backup.sql', 'backups'],
    ['/backups/db.tar', 'backups'],
    ['/backup', 'backups'],
    ['/db/dump.sql.gz', 'backups'],
    ['/backup.zip', 'backups'],
    ['/site.tar.gz', 'backups'],
    ['/index.php.bak', 'backups'],
    ['/shell.php', 'webshells'],
    ['/wp-content/uploads/shell1.php', 'webshells'],
    ['/uploads/c99.php', 'webshells'],
    ['/alfa-rex.php', 'webshells'],
    ['/boaform/admin/formLogin', 'devices'],
    ['/cgi-bin/luci', 'devices'],
    ['/HNAP1/', 'devices'],
    ['/+CSCOE+/logon.html', 'devices'],
    ['/owa/auth/logon.aspx', 'devices'],
    ['/random.php', 'php_files'],
    ['/default.aspx', 'php_files'],
  ])('takes the paths scanners try for probes, in their groups (%s)', (raw, group) => {
    expect(probeAt(new ProbeCatalogue(DefaultCatalogue.GROUPS), raw)?.group).toBe(group);
  });

  it('compiles the shipped catalogue, with groups named as the settings take them', () => {
    const groups = DefaultCatalogue.GROUPS;

    expect(Object.keys(groups)).toEqual([
      'dotfiles',
      'wordpress',
      'db_admin',
      'server_info',
      'cms',
      'frameworks',
      'config_files',
      'backups',
      'webshells',
      'devices',
      'php_files',
    ]);
    expect(new ProbeCatalogue(groups).count()).toBe(Object.values(groups).reduce((sum, list) => sum + list.length, 0));
    expect(DefaultCatalogue.OFF).toEqual([DefaultCatalogue.PHP_FILES]);
    expect(Object.keys(DefaultCatalogue.groups())).not.toContain('php_files');
    expect(DefaultCatalogue.groups(['dotfiles', 'wordpress'])).toHaveProperty('php_files');
    expect(DefaultCatalogue.groups(['dotfiles', 'wordpress'])).not.toHaveProperty('dotfiles');
    expect(Object.isFrozen(groups) && Object.isFrozen(groups['dotfiles'])).toBe(true);
  });

  it('compares paths by segment, a NUL ending one, trailing dots and spaces dropped, a backslash read as a slash', () => {
    expect(ProbeCatalogue.segments('/A/./b//c/../D.. /e%00f')).toEqual(['a', 'b', 'd', 'e%00f']);
    expect(ProbeCatalogue.segments('/a/b\0c/...')).toEqual(['a', 'b']);
    expect(ProbeCatalogue.segments('/a\\b/../c')).toEqual(['a', 'c']);
    expect(ProbeCatalogue.segments('/../..')).toEqual([]);
    expect(ProbeCatalogue.segments(`/${'a'.repeat(ProbeCatalogue.MAX_PATH)}`)).toBeNull();
    expect(new ProbeCatalogue({ g: ['/aaa/'] }).find(`/${'a'.repeat(ProbeCatalogue.MAX_PATH)}`)).toBeNull();
  });

  it.each<[string, ProbeGroups, string[], string]>([
    ['a name in capitals', { Dotfiles: ['/.env'] }, [], '"Dotfiles" is not a probe group name'],
    ['a number for a name', { 3: ['/.env'] }, [], '"3" is not a probe group name'],
    [
      'a pattern that is not a string',
      { g: [['/.env']] as unknown as string[] },
      [],
      'A probe pattern must be a string, array given.',
    ],
    ['a bad pattern', { g: ['.env'] }, [], 'Probe pattern ".env" must start with'],
    ['a bad exception', { g: ['/.env'] }, ['/a/../b'], 'may not hold a "." or ".." segment'],
    [
      'too many patterns',
      { g: Array<string>(ProbeCatalogue.MAX_PATTERNS + 1).fill('/.env') },
      [],
      'at most 5000 patterns, 5001 given',
    ],
    [
      'too many exceptions',
      { g: ['/.env'] },
      Array<string>(ProbeCatalogue.MAX_PATTERNS + 1).fill('/.env'),
      'at most 5000 exceptions, 5001 given',
    ],
  ])('refuses a group name, a pattern or a catalogue that does not fit (%s)', (_name, groups, exceptions, message) => {
    expect(() => new ProbeCatalogue(groups, exceptions)).toThrow(InvalidProbePatternError);
    expect(() => new ProbeCatalogue(groups, exceptions)).toThrow(message);
  });

  it('stays fast on a long path of many segments', () => {
    const catalogue = new ProbeCatalogue(DefaultCatalogue.GROUPS);
    const path = '/phpmyadmin-x'.repeat(600);
    const start = process.hrtime.bigint();

    for (let i = 0; i < 20; i++) {
      catalogue.find(`${path}/abc`);
    }

    expect(Number(process.hrtime.bigint() - start) / 1e9).toBeLessThan(2.0);
  });

  it.each<[string, ProbeGroups, string[], boolean]>([
    ['a pattern', { x: ['nope'] }, [], false],
    ['too many patterns', { x: many(ProbeCatalogue.MAX_PATTERNS + 1, (n) => `/p${String(n)}x`) }, [], false],
    ['an exception', {}, ['nope'], true],
    ['too many exceptions', {}, many(ProbeCatalogue.MAX_PATTERNS + 1, (n) => `/p${String(n)}x`), true],
  ])(
    'says whether a pattern or an exception it cannot use is at fault (%s)',
    (_name, groups, exceptions, inExceptions) => {
      let caught: unknown = null;

      try {
        new ProbeCatalogue(groups, exceptions);
      } catch (error) {
        caught = error;
      }

      expect(caught).toBeInstanceOf(InvalidProbePatternError);
      expect((caught as InvalidProbePatternError).inExceptions).toBe(inExceptions);
    },
  );

  it('keeps an error that is already about an exception as it is', () => {
    const error = new InvalidProbePatternError('x', true);
    const pattern = new InvalidProbePatternError('y');

    expect(error.asException()).toBe(error);
    expect(pattern.asException()).toMatchObject({ message: 'y', inExceptions: true, cause: pattern });
  });
});
