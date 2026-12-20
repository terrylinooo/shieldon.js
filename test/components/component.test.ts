import { describe, expect, it, vi } from 'vitest';
import { Component } from '../../src/components/component.js';
import { ComponentStage } from '../../src/components/component-stage.js';
import { Condition, type ConditionOptions } from '../../src/components/condition.js';
import { InvalidComponentError } from '../../src/components/invalid-component.js';
import { Action } from '../../src/enums/action.js';
import { ComponentAction } from '../../src/enums/component-action.js';
import { ComponentMatch } from '../../src/enums/component-match.js';
import { ConditionField } from '../../src/enums/condition-field.js';
import { ConditionOperator } from '../../src/enums/condition-operator.js';
import { Reason } from '../../src/enums/reason.js';
import { StageCost } from '../../src/enums/stage-cost.js';
import { StageKind } from '../../src/enums/stage-kind.js';
import { InvalidArgumentError, LogicError } from '../../src/errors.js';
import { Visitor, type VisitorOptions } from '../../src/inspection/visitor.js';
import { IpRange } from '../../src/net/ip-range.js';

// The Glob cases of ComponentTest ("matches a glob with stars for any run
// of characters", "stays fast on a long path whatever the pattern") are in
// test/components/glob.test.ts.

function definition(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    name: 'Block the admin area',
    description: 'Nobody outside the office opens /admin.',
    match: 'all',
    action: 'deny',
    conditions: [
      { field: 'path', operator: 'prefix', value: '/admin' },
      { field: 'ip', operator: 'in_range', value: '192.0.2.0/24', negate: true },
    ],
    ...overrides,
  };
}

function condition(
  field: ConditionField,
  operator: ConditionOperator,
  value = '',
  options: ConditionOptions = {},
): Condition {
  return new Condition(field, operator, value, options);
}

function visitor(options: VisitorOptions = {}, ip = '192.0.2.1'): Visitor {
  return new Visitor(ip, options);
}

function refusal(run: () => unknown): InvalidComponentError {
  try {
    run();
  } catch (error) {
    if (error instanceof InvalidComponentError) {
      return error;
    }

    throw error;
  }

  throw new Error('The definition was accepted.');
}

describe('Component', () => {
  it('reads a definition and writes it back as stored', () => {
    const component = Component.fromArray(definition({ name: '  Block the admin area ' }), 4);

    expect(component.id).toBe(4);
    expect(component.stageId()).toBe('component:4');
    expect(component.toArray()).toEqual({
      name: 'Block the admin area',
      description: 'Nobody outside the office opens /admin.',
      match: 'all',
      action: 'deny',
      conditions: [
        { field: 'path', operator: 'prefix', value: '/admin', header: null, negate: false },
        { field: 'ip', operator: 'in_range', value: '192.0.2.0/24', header: null, negate: true },
      ],
    });
    expect(Component.fromArray(component.toArray(), 4)).toEqual(component);
    expect(Object.isFrozen(component)).toBe(true);
    expect(Object.isFrozen(component.conditions)).toBe(true);
  });

  it('describes itself as a custom stage checked in memory', () => {
    const stage = Component.fromArray(definition({ action: 'challenge' }), 2).describe();

    expect(stage.id).toBe('component:2');
    expect(stage.name).toBe('Block the admin area');
    expect(stage.kind).toBe(StageKind.Custom);
    expect(stage.verdicts).toEqual([Action.Challenge]);
    expect(stage.cost).toBe(StageCost.Memory);
  });

  it('has no stage id before it is stored', () => {
    expect(() => Component.fromArray(definition()).stageId()).toThrow(LogicError);
    expect(Component.fromArray(definition()).withId(7).stageId()).toBe('component:7');
  });

  it('reads the component id from a stage id', () => {
    expect(Component.idOf('component:12')).toBe(12);
    expect(Component.idOf('component:0')).toBeNull();
    expect(Component.idOf('component:x')).toBeNull();
    expect(Component.idOf('ip')).toBeNull();
    expect(Component.idOf('component:12\n')).toBeNull();
    expect(Component.idOf(`component:${String(Number.MAX_SAFE_INTEGER)}`)).toBe(Number.MAX_SAFE_INTEGER);
    // 18 digits fit a PHP int, not a JavaScript number without loss.
    expect(Component.idOf('component:999999999999999999')).toBeNull();
  });

  it.each<[string, Record<string, unknown>, string]>([
    ['no name', { name: ' ' }, 'name'],
    ['a name that is not text', { name: 5 }, 'name'],
    ['a name too long', { name: 'a'.repeat(101) }, 'name'],
    ['a name on two lines', { name: 'a\nb' }, 'name'],
    ['a description that is not text', { description: [] }, 'description'],
    ['a description too long', { description: 'a'.repeat(501) }, 'description'],
    ['a description with a control character', { description: 'a\x07' }, 'description'],
    ['no match', { match: 'some' }, 'match'],
    ['no action', { action: 'queue' }, 'action'],
    ['no conditions', { conditions: [] }, 'conditions'],
    ['conditions not a list', { conditions: { a: [] } }, 'conditions'],
    [
      'too many conditions',
      { conditions: Array.from({ length: 21 }, () => ({ field: 'method', operator: 'equals', value: 'GET' })) },
      'conditions',
    ],
    ['a condition that is not an array', { conditions: ['x'] }, 'conditions.0.field'],
    ['an unknown field', { conditions: [{ field: 'cookie', operator: 'equals', value: 'a' }] }, 'conditions.0.field'],
    [
      'an unknown operator',
      { conditions: [{ field: 'path', operator: 'regex', value: '/a' }] },
      'conditions.0.operator',
    ],
    [
      'an operator the field does not take',
      { conditions: [{ field: 'ip', operator: 'equals', value: '192.0.2.1' }] },
      'conditions.0.operator',
    ],
    [
      'a value that is not text',
      { conditions: [{ field: 'path', operator: 'equals', value: 1 }] },
      'conditions.0.value',
    ],
    ['a blank value', { conditions: [{ field: 'path', operator: 'equals', value: ' ' }] }, 'conditions.0.value'],
    [
      'a value too long',
      { conditions: [{ field: 'path', operator: 'equals', value: `/${'a'.repeat(512)}` }] },
      'conditions.0.value',
    ],
    [
      'a value with a control character',
      { conditions: [{ field: 'user_agent', operator: 'contains', value: 'bot\x00' }] },
      'conditions.0.value',
    ],
    [
      'a path without a slash',
      { conditions: [{ field: 'path', operator: 'prefix', value: 'admin' }] },
      'conditions.0.value',
    ],
    [
      'a path with a trailing slash',
      { conditions: [{ field: 'path', operator: 'equals', value: '/admin/' }] },
      'conditions.0.value',
    ],
    [
      'a path with a doubled slash',
      { conditions: [{ field: 'path', operator: 'prefix', value: '//admin' }] },
      'conditions.0.value',
    ],
    [
      'a path with a dot segment',
      { conditions: [{ field: 'path', operator: 'prefix', value: '/x/../admin' }] },
      'conditions.0.value',
    ],
    [
      'a path percent-encoded',
      { conditions: [{ field: 'path', operator: 'glob', value: '/%61dmin/*' }] },
      'conditions.0.value',
    ],
    [
      'a pattern with too many stars',
      { conditions: [{ field: 'path', operator: 'glob', value: `/${'*a'.repeat(9)}` }] },
      'conditions.0.value',
    ],
    [
      'a method not known',
      { conditions: [{ field: 'method', operator: 'equals', value: 'get' }] },
      'conditions.0.value',
    ],
    [
      'an address that is not one',
      { conditions: [{ field: 'ip', operator: 'in_range', value: '192.0.2.300' }] },
      'conditions.0.value',
    ],
    ['a header without a name', { conditions: [{ field: 'header', operator: 'present' }] }, 'conditions.0.header'],
    [
      'a header name that is not text',
      { conditions: [{ field: 'header', operator: 'present', header: 5 }] },
      'conditions.0.header',
    ],
    [
      'a header name with a space',
      { conditions: [{ field: 'header', operator: 'present', header: 'X Key' }] },
      'conditions.0.header',
    ],
    [
      'a header name on another field',
      { conditions: [{ field: 'path', operator: 'prefix', value: '/', header: 'X-Key' }] },
      'conditions.0.header',
    ],
    [
      'a value for "present"',
      { conditions: [{ field: 'header', operator: 'present', header: 'X-Key', value: 'a' }] },
      'conditions.0.value',
    ],
    [
      'negate that is not a boolean',
      { conditions: [{ field: 'method', operator: 'equals', value: 'GET', negate: 'yes' }] },
      'conditions.0.negate',
    ],
  ])('refuses a definition that does not fit, naming the field (%s)', (_name, overrides, field) => {
    const error = refusal(() => Component.fromArray(definition(overrides)));

    expect(error.field).toBe(field);
    expect(error).toBeInstanceOf(InvalidArgumentError);
  });

  it('keeps the error of a condition as the cause of the one naming its place', () => {
    const error = refusal(() => Component.fromArray(definition({ conditions: [{ field: 'cookie' }] })));
    const cause = error.cause;

    expect(error.message).toBe('Choose what the condition reads: path, method, header, user_agent or ip.');
    expect(cause).toBeInstanceOf(InvalidComponentError);
    expect((cause as InvalidComponentError).field).toBe('field');
    expect(new InvalidComponentError('No field.').under('conditions.1').field).toBe('conditions.1');
  });

  it('reads a definition decoded from JSON: a list as an object, null for a missing value, an empty header name', () => {
    const component = Component.fromArray({
      name: 'Keys',
      description: null,
      match: 'any',
      action: 'allow',
      conditions: { 0: { field: 'header', operator: 'present', header: 'X-Key', value: null, negate: null } },
    });

    expect(component.description).toBe('');
    expect(component.conditions[0]?.toArray()).toEqual({
      field: 'header',
      operator: 'present',
      value: '',
      header: 'X-Key',
      negate: false,
    });
    expect(Condition.fromArray({ field: 'method', operator: 'equals', value: 'GET', header: '' }).header).toBeNull();
    expect(refusal(() => Component.fromArray(null)).field).toBe('name');
  });

  it('says how to write a path the application sees', () => {
    expect(() =>
      Component.fromArray(
        definition({ conditions: [{ field: 'path', operator: 'prefix', value: '/%61dmin//users/' }] }),
      ),
    ).toThrow('trailing "/": /admin/users');
  });

  it('refuses an id that is not positive', () => {
    expect(() => Component.fromArray(definition(), 0)).toThrow(/positive/);
    expect(() => Component.fromArray(definition(), 1.5)).toThrow(/positive/);
    expect(() => Component.fromArray(definition(), Number.MAX_SAFE_INTEGER + 1)).toThrow(/positive/);
  });

  it('passes on an error of the range parser that is not about the value', () => {
    const bug = new Error('broken');
    const parse = vi.spyOn(IpRange, 'parse').mockImplementation(() => {
      throw bug;
    });

    try {
      expect(() => condition(ConditionField.Ip, ConditionOperator.InRange, '192.0.2.1')).toThrow(bug);
    } finally {
      parse.mockRestore();
    }
  });

  it.each<[string, Condition, Visitor, boolean]>([
    [
      'path equals',
      condition(ConditionField.Path, ConditionOperator.Equals, '/login'),
      visitor({ path: '/login' }),
      true,
    ],
    [
      'path equals is case-sensitive',
      condition(ConditionField.Path, ConditionOperator.Equals, '/login'),
      visitor({ path: '/Login' }),
      false,
    ],
    [
      'path equals ignores a trailing slash',
      condition(ConditionField.Path, ConditionOperator.Equals, '/login'),
      visitor({ path: '/login/' }),
      true,
    ],
    [
      'path prefix',
      condition(ConditionField.Path, ConditionOperator.Prefix, '/api'),
      visitor({ path: '/api/v1/users' }),
      true,
    ],
    [
      'path prefix, the path itself',
      condition(ConditionField.Path, ConditionOperator.Prefix, '/webhooks'),
      visitor({ path: '/webhooks' }),
      true,
    ],
    [
      'path prefix stops at a segment',
      condition(ConditionField.Path, ConditionOperator.Prefix, '/webhooks'),
      visitor({ path: '/webhooksevil' }),
      false,
    ],
    [
      'path prefix, the root',
      condition(ConditionField.Path, ConditionOperator.Prefix, '/'),
      visitor({ path: '/anything' }),
      true,
    ],
    [
      'path prefix, another path',
      condition(ConditionField.Path, ConditionOperator.Prefix, '/api'),
      visitor({ path: '/apix' }),
      false,
    ],
    [
      'path prefix, percent-encoded',
      condition(ConditionField.Path, ConditionOperator.Prefix, '/admin'),
      visitor({ path: '/%61dmin/users' }),
      true,
    ],
    [
      'path prefix, doubled slashes',
      condition(ConditionField.Path, ConditionOperator.Prefix, '/admin'),
      visitor({ path: '//admin' }),
      true,
    ],
    [
      'path prefix, dot segments',
      condition(ConditionField.Path, ConditionOperator.Prefix, '/admin'),
      visitor({ path: '/x/../admin' }),
      true,
    ],
    [
      'path prefix, trailing slash',
      condition(ConditionField.Path, ConditionOperator.Prefix, '/admin'),
      visitor({ path: '/admin/' }),
      true,
    ],
    [
      'path glob, percent-encoded',
      condition(ConditionField.Path, ConditionOperator.Glob, '/wp-*.php'),
      visitor({ path: '/wp-login%2Ephp' }),
      true,
    ],
    [
      'path glob',
      condition(ConditionField.Path, ConditionOperator.Glob, '/wp-*.php'),
      visitor({ path: '/wp-login.php' }),
      true,
    ],
    [
      'path glob, no match',
      condition(ConditionField.Path, ConditionOperator.Glob, '/wp-*.php'),
      visitor({ path: '/wp-login.php5' }),
      false,
    ],
    ['method', condition(ConditionField.Method, ConditionOperator.Equals, 'POST'), visitor({ method: 'post' }), true],
    [
      'method, another',
      condition(ConditionField.Method, ConditionOperator.Equals, 'POST'),
      visitor({ method: 'GET' }),
      false,
    ],
    [
      'GET also matches HEAD',
      condition(ConditionField.Method, ConditionOperator.Equals, 'GET'),
      visitor({ method: 'HEAD' }),
      true,
    ],
    [
      'HEAD does not match GET',
      condition(ConditionField.Method, ConditionOperator.Equals, 'HEAD'),
      visitor({ method: 'GET' }),
      false,
    ],
    [
      'header present',
      condition(ConditionField.Header, ConditionOperator.Present, '', { header: 'X-Api-Key' }),
      visitor({ headers: { 'x-api-key': 'k' } }),
      true,
    ],
    [
      'header blank is not present',
      condition(ConditionField.Header, ConditionOperator.Present, '', { header: 'X-Api-Key' }),
      visitor({ headers: { 'X-Api-Key': ' ' } }),
      false,
    ],
    [
      'header missing is not present',
      condition(ConditionField.Header, ConditionOperator.Present, '', { header: 'X-Api-Key' }),
      visitor(),
      false,
    ],
    [
      'header equals',
      condition(ConditionField.Header, ConditionOperator.Equals, 'yes', { header: 'X-Test' }),
      visitor({ headers: { 'X-Test': 'yes' } }),
      true,
    ],
    [
      'header equals is exact',
      condition(ConditionField.Header, ConditionOperator.Equals, 'yes', { header: 'X-Test' }),
      visitor({ headers: { 'X-Test': 'Yes' } }),
      false,
    ],
    [
      'header equals, missing',
      condition(ConditionField.Header, ConditionOperator.Equals, 'yes', { header: 'X-Test' }),
      visitor(),
      false,
    ],
    [
      'header contains',
      condition(ConditionField.Header, ConditionOperator.Contains, 'sqlmap', { header: 'X-Scanner' }),
      visitor({ headers: { 'X-Scanner': 'SQLMap/1.8' } }),
      true,
    ],
    [
      'header contains, missing',
      condition(ConditionField.Header, ConditionOperator.Contains, 'sqlmap', { header: 'X-Scanner' }),
      visitor(),
      false,
    ],
    [
      'user agent contains',
      condition(ConditionField.UserAgent, ConditionOperator.Contains, 'python-requests'),
      visitor({ userAgent: 'Python-Requests/2.31' }),
      true,
    ],
    [
      'user agent equals',
      condition(ConditionField.UserAgent, ConditionOperator.Equals, 'curl/8.0'),
      visitor({ userAgent: 'CURL/8.0' }),
      true,
    ],
    [
      'user agent equals, another',
      condition(ConditionField.UserAgent, ConditionOperator.Equals, 'curl/8.0'),
      visitor({ userAgent: 'curl/8.0.1' }),
      false,
    ],
    [
      'ip in a range',
      condition(ConditionField.Ip, ConditionOperator.InRange, '2001:db8::/32'),
      visitor({}, '2001:db8::1'),
      true,
    ],
    ['ip outside a range', condition(ConditionField.Ip, ConditionOperator.InRange, '2001:db8::/32'), visitor(), false],
    ['ip one address', condition(ConditionField.Ip, ConditionOperator.InRange, '192.0.2.1'), visitor(), true],
  ])('matches each field by its operator (%s)', (_name, given, request, matches) => {
    const negated = new Condition(given.field, given.operator, given.value, { header: given.header, negate: true });

    expect(given.matches(request)).toBe(matches);
    expect(negated.matches(request)).toBe(!matches);
  });

  it.each<[string, ComponentMatch, string, string, boolean]>([
    ['all, both hold', ComponentMatch.All, '/api/x', 'POST', true],
    ['all, one holds', ComponentMatch.All, '/api/x', 'GET', false],
    ['any, one holds', ComponentMatch.Any, '/home', 'POST', true],
    ['any, none holds', ComponentMatch.Any, '/home', 'GET', false],
  ])('needs every condition, or any (%s)', (_name, match, path, method, matches) => {
    const component = new Component(1, 'API writes', '', match, ComponentAction.Deny, [
      condition(ConditionField.Path, ConditionOperator.Prefix, '/api'),
      condition(ConditionField.Method, ConditionOperator.Equals, 'POST'),
    ]);

    expect(component.matches(visitor({ method, path }))).toBe(matches);
  });

  const webhooks = condition(ConditionField.Path, ConditionOperator.Prefix, '/webhooks');
  const admin = condition(ConditionField.Path, ConditionOperator.Prefix, '/admin');
  const notApi = condition(ConditionField.Path, ConditionOperator.Prefix, '/api', { negate: true });
  const post = condition(ConditionField.Method, ConditionOperator.Equals, 'POST');

  it.each<[string, ComponentAction, Condition[], string, string, boolean]>([
    ['an allow, its own path', ComponentAction.Allow, [webhooks], 'POST', '/webhooks/github', true],
    ['an allow, borrowed through ..', ComponentAction.Allow, [webhooks], 'POST', '/x/../webhooks', false],
    ['an allow, left through ..', ComponentAction.Allow, [webhooks], 'POST', '/webhooks/../admin', false],
    [
      'an allow, borrowed through //',
      ComponentAction.Allow,
      [condition(ConditionField.Path, ConditionOperator.Equals, '/webhooks/github')],
      'POST',
      '/webhooks//github',
      false,
    ],
    [
      'an allow, a dot segment inside its own path',
      ComponentAction.Allow,
      [webhooks],
      'POST',
      '/webhooks/./github',
      true,
    ],
    ['an allow, encoded only', ComponentAction.Allow, [webhooks], 'POST', '/%77ebhooks/github', true],
    ['an allow, a trailing slash', ComponentAction.Allow, [webhooks], 'POST', '/webhooks//', true],
    ['an allow, a leading //', ComponentAction.Allow, [webhooks], 'POST', '//webhooks', false],
    ['an allow, an encoded trailing /', ComponentAction.Allow, [webhooks], 'POST', '/webhooks%2F', false],
    ['an allow, an encoded leading /', ComponentAction.Allow, [webhooks], 'POST', '/%2Fwebhooks', false],
    ['an allow, an empty segment below it', ComponentAction.Allow, [webhooks], 'POST', '/webhooks//github', false],
    ['a deny, an encoded trailing /', ComponentAction.Deny, [admin], 'GET', '/admin%2F', true],
    ['a deny, a leading //', ComponentAction.Deny, [admin], 'GET', '//admin', true],
    [
      'an allow, a negated path dodged through ..',
      ComponentAction.Allow,
      [condition(ConditionField.Path, ConditionOperator.Prefix, '/admin', { negate: true })],
      'GET',
      '/admin/../home',
      false,
    ],
    ['a deny, its own path', ComponentAction.Deny, [admin], 'GET', '/admin', true],
    ['a deny, reached through ..', ComponentAction.Deny, [admin], 'GET', '/x/../admin', true],
    ['a deny, routed past ..', ComponentAction.Deny, [admin], 'GET', '/admin/../home', true],
    ['a deny, another path', ComponentAction.Deny, [admin], 'GET', '/x/../home', false],
    [
      'a challenge, reached through //',
      ComponentAction.Challenge,
      [condition(ConditionField.Path, ConditionOperator.Equals, '/login')],
      'GET',
      '/x//../login',
      true,
    ],
    [
      'a deny on POST and not /api, dodged through ..',
      ComponentAction.Deny,
      [post, notApi],
      'POST',
      '/login/../api',
      true,
    ],
    ['a deny on POST and not /api, the API itself', ComponentAction.Deny, [post, notApi], 'POST', '/api/orders', false],
  ])(
    'reads a path with "//", "." or ".." the safe way for what it does (%s)',
    (_name, action, conditions, method, path, matches) => {
      const component = new Component(1, 'Paths', '', ComponentMatch.All, action, conditions);

      expect(component.matches(visitor({ method, path }))).toBe(matches);
    },
  );

  it.each<[ComponentAction, Action]>([
    [ComponentAction.Allow, Action.Allow],
    [ComponentAction.Deny, Action.Deny],
    [ComponentAction.Challenge, Action.Challenge],
  ])('gives the component action as a verdict with its name, or passes (%s)', (action, verdict) => {
    const stage = new ComponentStage(
      new Component(1, 'Probe paths', '', ComponentMatch.Any, action, [
        condition(ConditionField.Path, ConditionOperator.Glob, '/.env*'),
      ]),
    );

    const given = stage.inspect(visitor({ path: '/.env.backup' }));

    expect(given?.action).toBe(verdict);
    expect(given?.reason).toBe(Reason.CustomRule);
    expect(given?.detail).toBe('Probe paths');
    expect(stage.inspect(visitor({ path: '/home' }))).toBeNull();
  });
});
