/** Toca neste computador até alguém atender: dois tons, a cada segundo. Devolve como parar. */
export function ring(): () => void {
  const context = new AudioContext();
  const beep = () => [880, 660].forEach((tone, i) => {
    const sound = context.createOscillator();
    sound.type = "square";
    sound.frequency.value = tone;
    sound.connect(context.destination);
    sound.start(context.currentTime + i * 0.3);
    sound.stop(context.currentTime + i * 0.3 + 0.2);
  });
  beep();
  const timer = setInterval(beep, 1_000);
  return () => {
    clearInterval(timer);
    void context.close();
  };
}
