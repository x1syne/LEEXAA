import type { JumpInput, PerformedSet } from '../shared/contracts';

function numberInRange(value: number | undefined, min: number, max: number, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    throw new RangeError(`${label}: допустимо число от ${min} до ${max}`);
  }
  return value;
}

export function calcJump(input: JumpInput): { heightCm: number; calculationVersion: string; protocol: string } {
  if (input.jumpType !== 'standing' && input.jumpType !== 'approach') {
    throw new RangeError('Неизвестный тип прыжка');
  }

  if (input.method === 'reach') {
    const standing = numberInRange(input.standingReachCm, 1, 500, 'Касание стоя, см');
    const touch = numberInRange(input.jumpTouchCm, standing, 500, 'Касание в прыжке, см');
    return {
      heightCm: touch - standing,
      calculationVersion: 'reach-v1',
      protocol: `reach-${input.jumpType}-v1`,
    };
  }

  if (input.method === 'flight') {
    const time = numberInRange(input.flightTimeS, 0.001, 2, 'Время полёта, с');
    return {
      heightCm: 9.80665 * time ** 2 / 8 * 100,
      calculationVersion: 'flight-v1',
      protocol: `flight-${input.jumpType}-v1`,
    };
  }

  throw new RangeError('Неизвестный метод измерения');
}

export function goalProgress(baseline: number, current: number, target: number): number {
  numberInRange(baseline, 0, 500, 'Стартовое значение, см');
  numberInRange(current, 0, 500, 'Текущее значение, см');
  numberInRange(target, 0, 500, 'Цель, см');
  if (target <= baseline) throw new RangeError('Цель должна быть выше стартового значения');
  return (current - baseline) / (target - baseline);
}

export function volumeKgReps(sets: PerformedSet[]): number {
  return sets.reduce((total, set) => {
    const reps = numberInRange(set.reps, 0, 10_000, 'Повторы');
    if (!Number.isInteger(reps)) throw new RangeError('Количество повторов должно быть целым');
    const loadKg = numberInRange(set.loadKg, 0, 2_000, 'Внешняя нагрузка, кг');
    return total + loadKg * reps;
  }, 0);
}
