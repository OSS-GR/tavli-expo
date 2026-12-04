import { chainAt, chainFlights, legEase, type Flight3D } from './flights3d';

const flight = (over: Partial<Flight3D> & Pick<Flight3D, 'id'>): Flight3D => ({
  owner: 'white',
  from: { x: 0, y: 0 },
  to: { x: 10, y: 0 },
  via: [],
  delay: 0,
  legMs: 200,
  ...over,
});

describe('chainFlights', () => {
  it('joins a checker that moves twice into one chain', () => {
    const chains = chainFlights([
      flight({ id: 'b', from: { x: 10, y: 0 }, to: { x: 20, y: 0 }, delay: 200 }),
      flight({ id: 'a' }),
    ]);
    expect(chains).toHaveLength(1);
    expect(chains[0]!.ids).toEqual(['a', 'b']);
    expect(chains[0]!.legs.map((l) => l.start)).toEqual([0, 200]);
    expect(chains[0]!.to).toEqual({ x: 20, y: 0 });
  });

  it('keeps two checkers apart: another owner, or a start before the landing', () => {
    expect(
      chainFlights([
        flight({ id: 'a' }),
        flight({ id: 'b', owner: 'black', from: { x: 10, y: 0 }, delay: 200 }),
      ]),
    ).toHaveLength(2);
    expect(
      chainFlights([flight({ id: 'a' }), flight({ id: 'b', from: { x: 10, y: 0 }, delay: 100 })]),
    ).toHaveLength(2);
  });

  it('gives each stop on the way its own leg', () => {
    const [chain] = chainFlights([flight({ id: 'a', via: [{ x: 5, y: 5 }], delay: 50 })]);
    expect(chain!.legs.map((l) => [l.start, l.to])).toEqual([
      [50, { x: 5, y: 5 }],
      [250, { x: 10, y: 0 }],
    ]);
  });
});

describe('chainAt', () => {
  const legs = chainFlights([flight({ id: 'a', via: [{ x: 5, y: 5 }], delay: 100 })])[0]!.legs;
  it('waits, flies each leg, then lands', () => {
    expect(chainAt(legs, 50)).toEqual({ leg: 0, t: 0 });
    expect(chainAt(legs, 200)).toEqual({ leg: 0, t: 0.5 });
    expect(chainAt(legs, 400)).toEqual({ leg: 1, t: 0.5 });
    expect(chainAt(legs, 500)).toEqual({ done: true });
  });
  it('eases in and out', () => {
    expect(legEase(0)).toBe(0);
    expect(legEase(0.5)).toBe(0.5);
    expect(legEase(1)).toBe(1);
    expect(legEase(2)).toBe(1);
  });
});
