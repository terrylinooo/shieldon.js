import { describe, expect, it } from 'vitest';
import { ProbeRule } from '../../src/inspection/rules/probe-rule.js';
import { Visitor } from '../../src/inspection/visitor.js';
import { DefaultCatalogue } from '../../src/probes/default-catalogue.js';
import { InvalidProbePatternError } from '../../src/probes/invalid-probe-pattern.js';
import { ProbeCatalogue } from '../../src/probes/probe-catalogue.js';
import { StaticAppRoutes } from '../../src/probes/static-app-routes.js';

describe('StaticAppRoutes', () => {
  it("says which path of the app's list takes a visitor's path, compared as the probes are", () => {
    const routes = new StaticAppRoutes(['/info.php', '/admin/', '**/status.json']);

    expect(routes.answering(new Visitor('192.0.2.1', { path: '/%69nfo.PHP' }))).toBe('/info.php');
    expect(routes.answering(new Visitor('192.0.2.1', { path: '/admin/backups' }))).toBe('/admin/');
    expect(routes.answering(new Visitor('192.0.2.1', { path: '/api/status.json' }))).toBe('**/status.json');
    expect(routes.answering(new Visitor('192.0.2.1', { path: '/.env' }))).toBeNull();
  });

  it("lets the app's paths through the probes stage", () => {
    const stage = new ProbeRule(new ProbeCatalogue(DefaultCatalogue.groups()), {
      routes: new StaticAppRoutes(['/info.php']),
    });

    expect(stage.inspect(new Visitor('192.0.2.1', { path: '/info.php' }))).toBeNull();
    expect(stage.inspect(new Visitor('192.0.2.1', { path: '/phpinfo.php' }))).not.toBeNull();
  });

  it('refuses a path that is not a pattern', () => {
    expect(() => new StaticAppRoutes(['info.php'])).toThrow(InvalidProbePatternError);
    expect(() => new StaticAppRoutes(['info.php'])).toThrow('must start with');
  });
});
