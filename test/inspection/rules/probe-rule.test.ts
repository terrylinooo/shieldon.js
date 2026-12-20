import { beforeEach, describe, expect, it } from 'vitest';
import type { AppRoutes } from '../../../src/contracts/app-routes.js';
import { Action } from '../../../src/enums/action.js';
import { Reason } from '../../../src/enums/reason.js';
import { StageCost } from '../../../src/enums/stage-cost.js';
import { StageKind } from '../../../src/enums/stage-kind.js';
import { InvalidArgumentError } from '../../../src/errors.js';
import { BanRequest } from '../../../src/inspection/ban-request.js';
import { ProbeRule, type ProbeRuleOptions } from '../../../src/inspection/rules/probe-rule.js';
import { TrustedBot } from '../../../src/inspection/rules/trusted-bot.js';
import { Visitor } from '../../../src/inspection/visitor.js';
import { ProbeCatalogue } from '../../../src/probes/probe-catalogue.js';

let catalogue: ProbeCatalogue;

beforeEach(() => {
  catalogue = new ProbeCatalogue({ dotfiles: ['**/.env', '**/.git/'], server_info: ['/info.php'] }, ['/docs/.env']);
});

function probeVisitor(path: string, headers: Readonly<Record<string, string>> = {}, userAgent = 'curl/8.5'): Visitor {
  return new Visitor('203.0.113.7', { userAgent, headers, path });
}

/** The app's routes as a list of the paths they answer. */
function appRoutes(...paths: string[]): AppRoutes & { asked: number } {
  return {
    asked: 0,
    answering(visitor: Visitor): string | null {
      this.asked++;

      return paths.includes(visitor.normalizedPath) ? visitor.normalizedPath : null;
    },
  };
}

describe('ProbeRule', () => {
  it('describes itself as a rule that denies and asks for bans, checked in memory', () => {
    const stage = ProbeRule.describe();

    expect(stage.id).toBe('probes');
    expect(stage.name).toBe('Scanner probes');
    expect(stage.kind).toBe(StageKind.Rule);
    expect(stage.verdicts).toEqual([Action.Deny]);
    expect(stage.cost).toBe(StageCost.Memory);
    expect(stage.bans).toBe(true);
    expect(stage.settings).toEqual(['probes.']);
  });

  it('denies a probe and asks for a ban of a day at the third within 10 minutes', () => {
    const verdict = new ProbeRule(catalogue).inspect(probeVisitor('/laravel/%2eENV'));

    expect(verdict).toMatchObject({
      action: Action.Deny,
      reason: Reason.ScanProbe,
      detail: '/laravel/.env (dotfiles: **/.env)',
      ban: new BanRequest(86400, 3, 600),
    });
  });

  it.each<[string, number | null, number, number, BanRequest]>([
    ['at the first, for an hour', 3600, 1, 600, BanRequest.for(3600)],
    ['at the fifth in a minute, for good', null, 5, 60, BanRequest.forGood().waitingFor(5, 60)],
  ])('asks for the ban it is set to (%s)', (_name, banSeconds, banAfter, banWindow, ban) => {
    expect(
      new ProbeRule(catalogue, { banSeconds, banAfter, banWindow }).inspect(probeVisitor('/.git/config'))?.ban,
    ).toEqual(ban);
  });

  it.each(['/', '/about', '/environment', '/docs/.env', '/info.php/x'])(
    'lets through what is no probe, or one an exception covers (%s)',
    (path) => {
      expect(new ProbeRule(catalogue).inspect(probeVisitor(path))).toBeNull();
    },
  );

  it("lets the app's own route win, asking it only of a probe", () => {
    const routes = appRoutes('/info.php');
    const stage = new ProbeRule(catalogue, { routes });

    expect(stage.inspect(probeVisitor('/info.php'))).toBeNull();
    expect(stage.inspect(probeVisitor('/about'))).toBeNull();
    expect(stage.inspect(probeVisitor('/docs/.env'))).toBeNull();
    expect(routes.asked).toBe(1);
    expect(stage.inspect(probeVisitor('/.env'))?.reason).toBe(Reason.ScanProbe);
    expect(routes.asked).toBe(2);
  });

  it('denies without a ban what a browser fetched for another site, unless set to ban it', () => {
    const embedded = probeVisitor(
      '/.env',
      { 'sec-fetch-site': 'cross-site', 'sec-fetch-dest': 'image', 'sec-fetch-mode': 'no-cors' },
      'Mozilla/5.0',
    );

    expect(new ProbeRule(catalogue).inspect(embedded)).toMatchObject({
      action: Action.Deny,
      ban: null,
      detail:
        "/.env (dotfiles: **/.env), Sec-Fetch-Site cross-site, Sec-Fetch-Dest image, Sec-Fetch-Mode no-cors: a browser's request, not banned",
    });
    expect(new ProbeRule(catalogue, { banCrossSite: true }).inspect(embedded)?.ban).toEqual(
      new BanRequest(86400, 3, 600),
    );
  });

  it('bans a client claiming to be a trusted crawler for 10 minutes at most', () => {
    const verdict = new ProbeRule(catalogue, { crawlers: TrustedBot.defaults() }).inspect(
      probeVisitor('/.env', {}, 'Mozilla/5.0 (compatible; Googlebot/2.1)'),
    );

    expect(verdict?.detail).toBe('/.env (dotfiles: **/.env), claims google unverified');
    expect(verdict?.ban).toEqual(new BanRequest(600, 3, 600));
  });

  it.each<[string, ProbeRuleOptions, string]>([
    ['no time', { banSeconds: 0 }, 'between 1 and 3153600000 seconds (null for good), 0 given'],
    ['no request', { banSeconds: 3600, banAfter: 0 }, 'between 1 and 100 requests, 0 given'],
    ['too many requests', { banSeconds: 3600, banAfter: 101 }, 'between 1 and 100 requests, 101 given'],
    [
      'no window',
      { banSeconds: 3600, banAfter: 3, banWindow: 0 },
      'A ban that waits for 3 requests needs a window of between 1 and 86400 seconds, 0 given.',
    ],
    [
      'a window over a day',
      { banSeconds: 3600, banAfter: 3, banWindow: 86401 },
      'between 1 and 86400 seconds, 86401 given',
    ],
  ])('refuses ban settings out of range (%s)', (_name, options, message) => {
    expect(() => new ProbeRule(catalogue, options)).toThrow(InvalidArgumentError);
    expect(() => new ProbeRule(catalogue, options)).toThrow(message);
  });
});
