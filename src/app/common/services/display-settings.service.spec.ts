import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {provideHttpClient} from '@angular/common/http';
import {HttpTestingController, provideHttpClientTesting} from '@angular/common/http/testing';
import {TestBed} from '@angular/core/testing';
import {User} from 'src/app/api/models/user/user';
import {UserService} from 'src/app/api/services/user.service';
import API_URL from 'src/app/config/constants/apiUrl';
import {DisplaySettingsService} from './display-settings.service';

describe('DisplaySettingsService', () => {
  let service: DisplaySettingsService;
  let httpMock: HttpTestingController;
  let userServiceStub: {currentUser: User};

  beforeEach(() => {
    localStorage.clear();
    const user = new User();
    user.id = 42;
    userServiceStub = {currentUser: user};

    TestBed.configureTestingModule({
      providers: [
        DisplaySettingsService,
        {provide: UserService, useValue: userServiceStub},
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    service = TestBed.inject(DisplaySettingsService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    service.resetToDefaults();
    localStorage.clear();
  });

  it('applies user preferences to document root on login', () => {
    const user = new User();
    user.id = 42;
    user.themePreference = 'dark';
    user.textSize = 'large';
    user.dyslexiaFont = true;
    user.highContrast = true;
    user.reducedMotion = true;

    service.applyFromUser(user);

    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(document.documentElement.getAttribute('data-text-size')).toBe('large');
    expect(document.documentElement.classList.contains('df-dyslexia-font')).toBe(true);
    expect(document.documentElement.classList.contains('df-high-contrast')).toBe(true);
    expect(document.documentElement.classList.contains('df-reduced-motion')).toBe(true);
  });

  it('persists preferences to PUT /users/:id and updates currentUser', () => {
    service
      .saveSettings({
        themePreference: 'dark',
        textSize: 'extra_large',
        dyslexiaFont: true,
        highContrast: false,
        reducedMotion: true,
      })
      .subscribe();

    const req = httpMock.expectOne(`${API_URL}/users/42`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({
      user: {
        theme_preference: 'dark',
        text_size: 'extra_large',
        dyslexia_font: true,
        high_contrast: false,
        reduced_motion: true,
      },
    });
    req.flush({});

    expect(userServiceStub.currentUser.themePreference).toBe('dark');
    expect(userServiceStub.currentUser.textSize).toBe('extra_large');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(document.documentElement.getAttribute('data-text-size')).toBe('extra_large');
  });

  it('resets document classes and attributes to defaults on sign-out', () => {
    service.applyFromUser(
      Object.assign(new User(), {
        id: 42,
        themePreference: 'dark',
        textSize: 'extra_large',
        dyslexiaFont: true,
        highContrast: true,
        reducedMotion: true,
      }),
    );

    service.resetToDefaults();

    expect(document.documentElement.getAttribute('data-text-size')).toBe('medium');
    expect(document.documentElement.classList.contains('df-dyslexia-font')).toBe(false);
    expect(document.documentElement.classList.contains('df-high-contrast')).toBe(false);
    expect(document.documentElement.classList.contains('df-reduced-motion')).toBe(false);
  });
});
