import {HttpClient} from '@angular/common/http';
import {Injectable, OnDestroy} from '@angular/core';
import {BehaviorSubject, Observable, map, tap} from 'rxjs';
import {User} from 'src/app/api/models/user/user';
import {UserService} from 'src/app/api/services/user.service';
import API_URL from 'src/app/config/constants/apiUrl';

export type ThemePreference = 'light' | 'dark' | 'system';
export type TextSizePreference = 'small' | 'medium' | 'large' | 'extra_large';

export interface DisplaySettings {
  themePreference: ThemePreference;
  textSize: TextSizePreference;
  dyslexiaFont: boolean;
  highContrast: boolean;
  reducedMotion: boolean;
}

export const DEFAULT_DISPLAY_SETTINGS: DisplaySettings = {
  themePreference: 'system',
  textSize: 'medium',
  dyslexiaFont: false,
  highContrast: false,
  reducedMotion: false,
};

const STORAGE_KEY = 'doubtfire_display_settings';

@Injectable()
export class DisplaySettingsService implements OnDestroy {
  private readonly settingsSubject: BehaviorSubject<DisplaySettings> = new BehaviorSubject(
    this.loadStoredSettings(),
  );
  public readonly settings$ = this.settingsSubject.asObservable();

  private mediaQuery: MediaQueryList | null = null;
  private readonly mediaListener = () => {
    if (this.settingsSubject.value.themePreference === 'system') {
      this.applyToDocument(this.settingsSubject.value);
    }
  };

  constructor(
    private readonly http: HttpClient,
    private readonly userService: UserService,
  ) {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      this.mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
      this.mediaQuery.addEventListener('change', this.mediaListener);
    }
    this.applyToDocument(this.settingsSubject.value);
  }

  public ngOnDestroy(): void {
    this.mediaQuery?.removeEventListener('change', this.mediaListener);
  }

  public get currentSettings(): DisplaySettings {
    return this.settingsSubject.value;
  }

  public applyFromUser(user: User | null | undefined): void {
    if (!user || user.id === undefined) {
      return;
    }

    const next: DisplaySettings = {
      themePreference: this.normalizeTheme(user.themePreference),
      textSize: this.normalizeTextSize(user.textSize),
      dyslexiaFont: Boolean(user.dyslexiaFont),
      highContrast: Boolean(user.highContrast),
      reducedMotion: Boolean(user.reducedMotion),
    };

    this.setAndApply(next);
  }

  public resetToDefaults(): void {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage errors in restricted environments
    }
    this.settingsSubject.next({...DEFAULT_DISPLAY_SETTINGS});
    this.applyToDocument(DEFAULT_DISPLAY_SETTINGS);
  }

  public previewSettings(partial: Partial<DisplaySettings>): void {
    const merged: DisplaySettings = {
      ...this.settingsSubject.value,
      ...partial,
    };
    this.applyToDocument(merged);
  }

  public saveSettings(settings: DisplaySettings): Observable<DisplaySettings> {
    const normalized: DisplaySettings = {
      themePreference: this.normalizeTheme(settings.themePreference),
      textSize: this.normalizeTextSize(settings.textSize),
      dyslexiaFont: Boolean(settings.dyslexiaFont),
      highContrast: Boolean(settings.highContrast),
      reducedMotion: Boolean(settings.reducedMotion),
    };

    const user = this.userService.currentUser;
    if (!user || user.id === undefined) {
      this.setAndApply(normalized);
      return new Observable<DisplaySettings>((observer) => {
        observer.next(normalized);
        observer.complete();
      });
    }

    return this.http
      .put<Record<string, unknown>>(`${API_URL}/users/${user.id}`, {
        user: {
          theme_preference: normalized.themePreference,
          text_size: normalized.textSize,
          dyslexia_font: normalized.dyslexiaFont,
          high_contrast: normalized.highContrast,
          reduced_motion: normalized.reducedMotion,
        },
      })
      .pipe(
        tap(() => {
          user.themePreference = normalized.themePreference;
          user.textSize = normalized.textSize;
          user.dyslexiaFont = normalized.dyslexiaFont;
          user.highContrast = normalized.highContrast;
          user.reducedMotion = normalized.reducedMotion;
          this.setAndApply(normalized);
        }),
        map(() => normalized),
      );
  }

  public resolveEffectiveTheme(pref: ThemePreference): 'light' | 'dark' {
    if (pref === 'dark' || pref === 'light') {
      return pref;
    }
    if (this.mediaQuery?.matches) {
      return 'dark';
    }
    return 'light';
  }

  private setAndApply(settings: DisplaySettings): void {
    this.settingsSubject.next(settings);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage errors
    }
    this.applyToDocument(settings);
  }

  private applyToDocument(settings: DisplaySettings): void {
    if (typeof document === 'undefined') {
      return;
    }

    const root = document.documentElement;
    const body = document.body;
    const effectiveTheme = this.resolveEffectiveTheme(settings.themePreference);

    root.setAttribute('data-theme', effectiveTheme);
    root.setAttribute('data-theme-pref', settings.themePreference);
    root.setAttribute('data-text-size', settings.textSize);
    root.style.colorScheme = effectiveTheme;

    root.classList.toggle('df-theme-dark', effectiveTheme === 'dark');
    root.classList.toggle('df-theme-light', effectiveTheme === 'light');
    root.classList.toggle('df-dyslexia-font', settings.dyslexiaFont);
    root.classList.toggle('df-high-contrast', settings.highContrast);
    root.classList.toggle('df-reduced-motion', settings.reducedMotion);

    if (body) {
      body.classList.toggle('df-theme-dark', effectiveTheme === 'dark');
      body.classList.toggle('df-dyslexia-font', settings.dyslexiaFont);
      body.classList.toggle('df-high-contrast', settings.highContrast);
      body.classList.toggle('df-reduced-motion', settings.reducedMotion);
    }
  }

  private loadStoredSettings(): DisplaySettings {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        return {...DEFAULT_DISPLAY_SETTINGS};
      }
      const parsed = JSON.parse(raw) as Partial<DisplaySettings>;
      return {
        themePreference: this.normalizeTheme(parsed.themePreference),
        textSize: this.normalizeTextSize(parsed.textSize),
        dyslexiaFont: Boolean(parsed.dyslexiaFont),
        highContrast: Boolean(parsed.highContrast),
        reducedMotion: Boolean(parsed.reducedMotion),
      };
    } catch {
      return {...DEFAULT_DISPLAY_SETTINGS};
    }
  }

  private normalizeTheme(value: unknown): ThemePreference {
    if (value === 'light' || value === 'dark' || value === 'system') {
      return value;
    }
    return 'system';
  }

  private normalizeTextSize(value: unknown): TextSizePreference {
    if (value === 'small' || value === 'medium' || value === 'large' || value === 'extra_large') {
      return value;
    }
    return 'medium';
  }
}
