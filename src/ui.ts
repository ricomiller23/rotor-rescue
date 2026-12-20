import { LEVELS } from './levels';
import { GameState, GameStats, QualityLevel } from './types';

export interface UICallbacks {
  onStartGame: (levelIndex: number) => void;
  onNextLevel: () => void;
  onRetryLevel: () => void;
  onReturnTitle: () => void;
  onQualityChange: (q: QualityLevel) => void;
  onToggleMute: () => boolean;
  onPauseChange: (paused: boolean) => void;
  onUiClick: () => void;
}

export class GameUI {
  private hudEl = document.getElementById('hud')!;
  private titleEl = document.getElementById('title-screen')!;
  private debriefEl = document.getElementById('debrief-screen')!;
  private touchEl = document.getElementById('touch-controls')!;
  private bannerEl = document.getElementById('banner')!;
  private dialogEl = document.getElementById('settings-dialog') as HTMLDialogElement;

  private levelNameEl = document.getElementById('hud-level-name')!;
  private savedEl = document.getElementById('stat-saved')!;
  private aboardEl = document.getElementById('stat-aboard')!;
  private lostEl = document.getElementById('stat-lost')!;
  private killedEl = document.getElementById('stat-killed')!;
  private livesEl = document.getElementById('stat-lives')!;
  private hullFillEl = document.getElementById('hull-fill')!;
  private facingEl = document.getElementById('stat-facing')!;
  private fpsEl = document.getElementById('stat-fps')!;
  private muteBtn = document.getElementById('btn-mute') as HTMLButtonElement;

  private debriefBadgeEl = document.getElementById('debrief-badge')!;
  private debriefTitleEl = document.getElementById('debrief-title')!;
  private debriefSubEl = document.getElementById('debrief-subtitle')!;
  private celebrationRowEl = document.getElementById('celebration-row')!;
  private debriefSavedEl = document.getElementById('debrief-saved')!;
  private debriefLostEl = document.getElementById('debrief-lost')!;
  private debriefKilledEl = document.getElementById('debrief-killed')!;
  private nextLevelBtn = document.getElementById('btn-next-level') as HTMLButtonElement;

  private selectedLevel = 0;
  private selectedQuality: QualityLevel = 'high';
  private forceTouchVisible: boolean | null = null;
  private bannerTimer: number | null = null;

  private prevSaved = -1;
  private prevAboard = -1;
  private prevLost = -1;
  private prevKilled = -1;

  constructor(private callbacks: UICallbacks) {
    this.bindEvents();
    this.installDialogLightDismissFallback();
    this.detectDefaultQuality();
  }

  private detectDefaultQuality(): void {
    const isSmallScreen = window.innerWidth <= 820 || navigator.maxTouchPoints > 0;
    this.setQualityUI(isSmallScreen ? 'med' : 'high');
    this.callbacks.onQualityChange(this.selectedQuality);
  }

  private bindEvents(): void {
    // Level picker on title screen
    const levelButtons = document.querySelectorAll<HTMLButtonElement>('#level-picker [data-level]');
    levelButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onUiClick();
        this.selectedLevel = Number(btn.dataset.level ?? 0);
        levelButtons.forEach((b) => b.classList.toggle('is-selected', b === btn));
      });
    });

    // Quality pickers (title screen + settings dialog)
    const qualityButtons = document.querySelectorAll<HTMLButtonElement>('[data-quality]');
    qualityButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onUiClick();
        const q = (btn.dataset.quality as QualityLevel) ?? 'high';
        this.setQualityUI(q);
        this.callbacks.onQualityChange(q);
      });
    });

    // Start & Help on title screen
    document.getElementById('btn-start')!.addEventListener('click', () => {
      this.callbacks.onUiClick();
      this.callbacks.onStartGame(this.selectedLevel);
    });

    document.getElementById('btn-title-help')!.addEventListener('click', () => {
      this.callbacks.onUiClick();
      this.openSettingsDialog();
    });

    // HUD buttons
    this.muteBtn.addEventListener('click', () => {
      const muted = this.callbacks.onToggleMute();
      this.updateMuteIcon(muted);
    });

    document.getElementById('btn-settings')!.addEventListener('click', () => {
      this.callbacks.onUiClick();
      this.openSettingsDialog();
    });

    // Touch controls manual toggle
    document.getElementById('btn-toggle-touch')!.addEventListener('click', () => {
      this.callbacks.onUiClick();
      const currentlyShown = !this.touchEl.classList.contains('hidden');
      this.forceTouchVisible = !currentlyShown;
      this.touchEl.classList.toggle('hidden', !this.forceTouchVisible);
    });

    // Debrief screen buttons
    this.nextLevelBtn.addEventListener('click', () => {
      this.callbacks.onUiClick();
      this.callbacks.onNextLevel();
    });

    document.getElementById('btn-retry-level')!.addEventListener('click', () => {
      this.callbacks.onUiClick();
      this.callbacks.onRetryLevel();
    });

    document.getElementById('btn-return-title')!.addEventListener('click', () => {
      this.callbacks.onUiClick();
      this.callbacks.onReturnTitle();
    });

    // Native <dialog> close handling (always reset returnValue per Modern Web Guidance)
    this.dialogEl.addEventListener('close', () => {
      const choice = this.dialogEl.returnValue;
      this.dialogEl.returnValue = '';
      if (choice === 'restart') {
        this.callbacks.onPauseChange(false);
        this.callbacks.onRetryLevel();
      } else if (choice === 'title') {
        this.callbacks.onPauseChange(false);
        this.callbacks.onReturnTitle();
      } else {
        this.callbacks.onPauseChange(false);
      }
    });
  }

  /**
   * Fallback light-dismiss for browsers without native <dialog closedby="any"> support.
   */
  private installDialogLightDismissFallback(): void {
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const outside = (e: PointerEvent, dialog: HTMLDialogElement) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      let pressedOutside = false;
      this.dialogEl.addEventListener('pointerdown', (e) => {
        pressedOutside = outside(e, this.dialogEl);
      });
      this.dialogEl.addEventListener('pointerup', (e) => {
        if (pressedOutside && outside(e, this.dialogEl)) {
          this.dialogEl.close('resume');
        }
      });
    }
  }

  public setQualityUI(q: QualityLevel): void {
    this.selectedQuality = q;
    const buttons = document.querySelectorAll<HTMLButtonElement>('[data-quality]');
    buttons.forEach((b) => b.classList.toggle('is-selected', b.dataset.quality === q));
  }

  public updateMuteIcon(muted: boolean): void {
    this.muteBtn.textContent = muted ? '🔇' : '🔊';
  }

  public openSettingsDialog(): void {
    if (!this.dialogEl.open) {
      this.callbacks.onPauseChange(true);
      this.dialogEl.showModal();
    }
  }

  public closeSettingsDialog(): void {
    if (this.dialogEl.open) {
      this.dialogEl.close('resume');
    }
  }

  public isDialogOpen(): boolean {
    return this.dialogEl.open;
  }

  public showBanner(text: string, durationMs = 2600): void {
    this.bannerEl.textContent = text;
    this.bannerEl.classList.remove('hidden');
    if (this.bannerTimer !== null) window.clearTimeout(this.bannerTimer);
    this.bannerTimer = window.setTimeout(() => {
      this.bannerEl.classList.add('hidden');
    }, durationMs);
  }

  public setState(state: GameState, stats: GameStats): void {
    this.titleEl.classList.toggle('hidden', state !== 'title');
    this.hudEl.classList.toggle('hidden', state === 'title');

    const showDebrief = state === 'level_cleared' || state === 'game_over' || state === 'victory';
    this.debriefEl.classList.toggle('hidden', !showDebrief);

    const isTouchDevice = window.innerWidth <= 900 || navigator.maxTouchPoints > 0;
    const showTouch =
      state === 'playing' && (this.forceTouchVisible !== null ? this.forceTouchVisible : isTouchDevice);
    this.touchEl.classList.toggle('hidden', !showTouch);

    if (showDebrief) {
      this.debriefSavedEl.textContent = String(stats.saved);
      this.debriefLostEl.textContent = String(stats.lost);
      this.debriefKilledEl.textContent = String(stats.killed);

      if (state === 'game_over') {
        this.debriefBadgeEl.textContent = 'SQUADRON DOWN';
        this.debriefTitleEl.textContent = 'SORTIE FAILED';
        this.debriefSubEl.textContent = 'All rescue helicopters were lost. Regroup and fly again.';
        this.celebrationRowEl.classList.add('hidden');
        this.nextLevelBtn.classList.add('hidden');
      } else if (state === 'victory') {
        this.debriefBadgeEl.textContent = 'CAMPAIGN CLEARED';
        this.debriefTitleEl.textContent = 'ALL ZONES SECURED';
        this.debriefSubEl.textContent = 'Hostages are celebrating at base across all four theaters!';
        this.celebrationRowEl.classList.remove('hidden');
        this.nextLevelBtn.classList.add('hidden');
      } else {
        const lvl = LEVELS[stats.levelIndex];
        this.debriefBadgeEl.textContent = `ZONE ${stats.levelIndex + 1} CLEARED`;
        this.debriefTitleEl.textContent = `${lvl.name.toUpperCase()} SECURED`;
        this.debriefSubEl.textContent = `Rescued ${stats.saved} of ${stats.totalHostages} hostages. Ready for the next theater!`;
        this.celebrationRowEl.classList.remove('hidden');
        this.nextLevelBtn.classList.remove('hidden');
      }
    }
  }

  public updateHUD(stats: GameStats): void {
    const lvl = LEVELS[stats.levelIndex];
    this.levelNameEl.textContent = `${stats.levelIndex + 1}. ${lvl.name}`;

    this.setBouncyText(this.savedEl, String(stats.saved), stats.saved !== this.prevSaved);
    this.setBouncyText(
      this.aboardEl,
      `${stats.aboard}/${stats.capacity}`,
      stats.aboard !== this.prevAboard
    );
    this.setBouncyText(this.lostEl, String(stats.lost), stats.lost !== this.prevLost);
    this.setBouncyText(this.killedEl, String(stats.killed), stats.killed !== this.prevKilled);

    this.prevSaved = stats.saved;
    this.prevAboard = stats.aboard;
    this.prevLost = stats.lost;
    this.prevKilled = stats.killed;

    this.livesEl.textContent = String(stats.lives);
    this.facingEl.textContent = stats.facing.toUpperCase();
    this.fpsEl.textContent = String(Math.round(stats.fps));

    const pct = Math.max(0, Math.min(100, (stats.hull / stats.maxHull) * 100));
    this.hullFillEl.style.width = `${pct}%`;
    this.hullFillEl.style.background =
      pct > 50
        ? 'linear-gradient(90deg, #4be38a, #a6f77b)'
        : pct > 25
          ? 'linear-gradient(90deg, #f5b82e, #ffe066)'
          : 'linear-gradient(90deg, #e63946, #ff6b6b)';
  }

  private setBouncyText(el: HTMLElement, text: string, changed: boolean): void {
    if (el.textContent !== text) {
      el.textContent = text;
    }
    if (changed) {
      el.classList.remove('pop-bump');
      void el.offsetWidth;
      el.classList.add('pop-bump');
    }
  }

  public getTouchElements() {
    return {
      stickBase: document.getElementById('touch-stick-base')!,
      stickKnob: document.getElementById('touch-stick-knob')!,
      fireBtn: document.getElementById('touch-fire') as HTMLButtonElement,
      rotLeftBtn: document.getElementById('touch-rot-left') as HTMLButtonElement,
      rotRightBtn: document.getElementById('touch-rot-right') as HTMLButtonElement,
    };
  }
}
