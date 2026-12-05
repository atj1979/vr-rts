const KEY = 'glassreach.coach.v1';

export type CoachStep = 'select' | 'command' | 'done';

/**
 * Two real actions, then it gets out of the way.
 * A harness match stays quiet unless the URL asks for `coach=1`.
 */
export class Coach {
  step: CoachStep = 'select';
  private dismissed = false;

  constructor(query: URLSearchParams) {
    const flag = query.get('coach');
    if (flag === '0' || (query.has('harness') && flag !== '1')) {
      this.step = 'done';
      this.dismissed = true;
      return;
    }
    if (flag === '1') return;
    try {
      if (localStorage.getItem(KEY) === 'done') {
        this.step = 'done';
        this.dismissed = true;
      }
    } catch {
      /* private mode */
    }
  }

  get active(): boolean {
    return !this.dismissed && this.step !== 'done';
  }

  get text(): string {
    if (this.step === 'select') return 'Select a Courier. Tap, click, or point.';
    if (this.step === 'command') return 'Send them. Hold and release, right-click, or point again.';
    return '';
  }

  note(event: 'select' | 'command'): void {
    if (this.dismissed || this.step === 'done') return;
    if (event === 'select' && this.step === 'select') this.step = 'command';
    else if (event === 'command') this.finish();
  }

  dismiss(): void {
    this.finish();
  }

  private finish(): void {
    this.step = 'done';
    this.dismissed = true;
    try {
      localStorage.setItem(KEY, 'done');
    } catch {
      /* private mode */
    }
  }
}
