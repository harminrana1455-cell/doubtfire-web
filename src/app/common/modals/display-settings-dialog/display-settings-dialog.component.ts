import {ChangeDetectionStrategy, Component, OnInit, Optional} from '@angular/core';
import {MatDialogRef} from '@angular/material/dialog';
import {AlertService} from 'src/app/common/services/alert.service';
import {
  DEFAULT_DISPLAY_SETTINGS,
  DisplaySettings,
  DisplaySettingsService,
  TextSizePreference,
  ThemePreference,
} from 'src/app/common/services/display-settings.service';

@Component({
  selector: 'f-display-settings-dialog',
  templateUrl: './display-settings-dialog.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class DisplaySettingsDialogComponent implements OnInit {
  public form: DisplaySettings = {...DEFAULT_DISPLAY_SETTINGS};
  public saving = false;
  private originalSettings: DisplaySettings = {...DEFAULT_DISPLAY_SETTINGS};

  public readonly themeOptions: {value: ThemePreference; label: string}[] = [
    {value: 'light', label: 'Light'},
    {value: 'dark', label: 'Dark'},
    {value: 'system', label: 'Match System'},
  ];

  public readonly textSizeOptions: {value: TextSizePreference; label: string}[] = [
    {value: 'small', label: 'Small'},
    {value: 'medium', label: 'Medium'},
    {value: 'large', label: 'Large'},
    {value: 'extra_large', label: 'Extra Large'},
  ];

  constructor(
    private readonly displaySettingsService: DisplaySettingsService,
    private readonly alerts: AlertService,
    @Optional() public readonly dialogRef?: MatDialogRef<DisplaySettingsDialogComponent>,
  ) {}

  public ngOnInit(): void {
    this.originalSettings = {...this.displaySettingsService.currentSettings};
    this.form = {...this.originalSettings};
  }

  public onSettingChange(): void {
    this.displaySettingsService.previewSettings(this.form);
  }

  public save(): void {
    this.saving = true;
    this.displaySettingsService.saveSettings(this.form).subscribe({
      next: (saved) => {
        this.saving = false;
        this.originalSettings = {...saved};
        this.alerts.success('Display and accessibility settings saved.', 2500);
        this.dialogRef?.close(saved);
      },
      error: () => {
        this.saving = false;
        this.alerts.error('Unable to save display and accessibility settings.', 4000);
      },
    });
  }

  public cancel(): void {
    this.displaySettingsService.previewSettings(this.originalSettings);
    this.dialogRef?.close();
  }

  public resetDefaults(): void {
    this.form = {...DEFAULT_DISPLAY_SETTINGS};
    this.onSettingChange();
  }
}
