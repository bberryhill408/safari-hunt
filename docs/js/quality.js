// Auto samples one second at a time. iOS can pace a perfectly healthy page at
// 30 Hz. Steady 30 should hold the current setting, even on a long drive.
export function autoQuality(touch, dpr) {
  const steps = [
    ['low', 1],
    ['medium', 1.25],
    ['medium', 1.75],
    ['high', 1.75],
  ].filter(([tier, scale]) => !(tier === 'medium' && scale === 1.25 && dpr <= 1.25));
  const ceiling = steps.length - (touch ? 2 : 1);
  let index = ceiling,
    slow = 0,
    fast = 0;
  return {
    start: steps[index],
    sample(fps) {
      slow = fps < 27 ? slow + 1 : 0;
      fast = fps >= 52 ? fast + 1 : 0;
      if (slow >= 3 && index > 0) index--;
      else if (fast >= 12 && index < ceiling) index++;
      else return;
      slow = fast = 0;
      return steps[index];
    },
  };
}
