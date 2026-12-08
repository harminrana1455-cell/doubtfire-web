import {PDFDocumentProxy, PdfViewerComponent} from 'ng2-pdf-viewer';
import {HttpResponse} from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Inject,
  Input,
  OnChanges,
  OnDestroy,
  OnInit,
  Optional,
  SimpleChanges,
  ViewChild,
} from '@angular/core';
import {Subscription} from 'rxjs';
import {
  AnnotationRect,
  SubmissionAnnotation,
  SubmissionAnnotationService,
  Task,
  UserService,
} from 'src/app/api/models/doubtfire-model';
import {FileDownloaderService} from '../file-downloader/file-downloader.service';
import {AlertService} from '../services/alert.service';

export type PdfAnnotationMode = 'none' | 'pin' | 'highlight';

interface DraftAnnotation {
  annotationType: 'pin' | 'highlight';
  pageNumber: number;
  x: number;
  y: number;
  width?: number;
  height?: number;
  rects?: AnnotationRect[];
  selectedText?: string;
  comment: string;
}

interface DragHighlightState {
  pageNumber: number;
  pageEl: HTMLElement;
  startClientX: number;
  startClientY: number;
  boxEl: HTMLElement;
}

@Component({
  selector: 'f-pdf-viewer',
  templateUrl: './pdf-viewer.component.html',
  styleUrls: ['./pdf-viewer.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class fPdfViewerComponent implements OnDestroy, OnChanges, OnInit {
  private readonly ZOOM_MIN = 0.5;
  private readonly ZOOM_MAX = 2.5;

  private _pdfUrl: string;
  public pdfBlobUrl: string;
  public useNativePdfViewer = false;
  public pdfTotalPages?: number | undefined;
  public pdfHasRendered: boolean = false;

  @Input() pdfUrl: string;
  @Input() startPage: number = 1;
  @Input() annotationTask?: Task;
  @Input() canAnnotate: boolean = false;
  @Input() annotationFileName?: string;
  @Input() submissionVersion?: string;
  @Input() submissionHistoryId?: number;

  public pageNumber: number = 1;

  @ViewChild(PdfViewerComponent) private pdfComponent: PdfViewerComponent;
  pdfSearchString: string;
  zoomValue = 1;
  loaded = false;

  // Annotation state
  public annotations: SubmissionAnnotation[] = [];
  public annotationMode: PdfAnnotationMode = 'none';
  public selectedAnnotation: SubmissionAnnotation | null = null;
  public draftAnnotation: DraftAnnotation | null = null;
  public editingAnnotationComment = false;
  public editCommentText = '';
  public isSavingAnnotation = false;
  public highlightedAnnotationId: number | null = null;

  private dragState: DragHighlightState | null = null;
  private subscriptions = new Subscription();

  constructor(
    private elementRef: ElementRef<HTMLElement>,
    @Inject(FileDownloaderService) private fileDownloader: FileDownloaderService,
    private alerts: AlertService,
    @Optional() private annotationService?: SubmissionAnnotationService,
    @Optional() private userService?: UserService,
  ) {}

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
    this.clearDragBox();
    this.releaseOwnBlob();
    this._pdfUrl = undefined;
  }

  // Blob URLs passed in belong to the caller, so only release ones this viewer downloaded
  private releaseOwnBlob(): void {
    if (this.pdfBlobUrl && this.pdfBlobUrl !== this._pdfUrl) {
      this.fileDownloader.releaseBlob(this.pdfBlobUrl);
    }
    this.pdfBlobUrl = null;
  }

  ngOnInit(): void {
    this.useNativePdfViewer = localStorage.getItem('useNativePdfViewer') === 'true';
    const storedZoomValue = parseFloat(localStorage.getItem('pdfViewerZoom')) || 1;
    // Clamp zoom value between ZOOM_MIN and ZOOM_MAX
    this.zoomValue = Math.min(Math.max(storedZoomValue, this.ZOOM_MIN), this.ZOOM_MAX);

    if (this.annotationService) {
      this.subscriptions.add(
        this.annotationService.focusAnnotation$.subscribe((event) => {
          if (!this.annotationTask || event.taskId !== this.annotationTask.id) {
            return;
          }
          if (this.useNativePdfViewer) {
            this.useNativePdfViewer = false;
            localStorage.setItem('useNativePdfViewer', 'false');
          }
          this.scrollToPage(event.pageNumber);
          const match = this.annotations.find((a) => a.id === event.annotationId) ?? null;
          this.selectedAnnotation = match;
          this.highlightedAnnotationId = event.annotationId;
          this.editingAnnotationComment = false;
          this.draftAnnotation = null;
          this.renderAllPageOverlays();
        }),
      );

      this.subscriptions.add(
        this.annotationService.annotationsChanged$.subscribe((event) => {
          if (this.annotationTask && event.taskId === this.annotationTask.id) {
            this.loadAnnotations();
          }
        }),
      );
    }
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['pdfUrl']) {
      this.pdfUrlChanges(changes['pdfUrl'].currentValue);
    }
    if (
      changes['annotationTask'] ||
      changes['annotationFileName'] ||
      changes['submissionVersion']
    ) {
      this.selectedAnnotation = null;
      this.draftAnnotation = null;
      this.editingAnnotationComment = false;
      this.loadAnnotations();
    }
  }

  pdfUrlChanges(value: string): void {
    if (this._pdfUrl !== value) {
      // Free the memory used by the old PDF blob
      this.releaseOwnBlob();

      // Get the new blob
      this._pdfUrl = value;
      this.loaded = false;
      this.pdfHasRendered = false;
      this.pdfTotalPages = undefined;
      this.pageNumber = 1;
      if (value?.startsWith('blob:')) {
        this.pdfBlobUrl = value;
      } else {
        this.downloadBlob(value);
      }
    }
  }

  public loadAnnotations(): void {
    if (
      !this.annotationService ||
      !this.annotationTask?.project?.id ||
      !this.annotationTask?.definition?.id
    ) {
      this.annotations = [];
      this.renderAllPageOverlays();
      return;
    }

    this.annotationService
      .getAnnotations(this.annotationTask.project.id, this.annotationTask.definition.id, {
        submissionVersion: this.submissionVersion,
        fileName: this.annotationFileName,
      })
      .subscribe({
        next: (items) => {
          this.annotations = items;
          if (this.selectedAnnotation) {
            this.selectedAnnotation =
              this.annotations.find((a) => a.id === this.selectedAnnotation.id) ?? null;
          }
          this.renderAllPageOverlays();
        },
        error: () => {
          // Silently keep existing state if annotations fail to load
        },
      });
  }

  public setAnnotationMode(mode: PdfAnnotationMode): void {
    if (!this.canAnnotate) {
      return;
    }
    this.annotationMode = this.annotationMode === mode ? 'none' : mode;
    if (this.annotationMode !== 'none' && this.useNativePdfViewer) {
      this.useNativePdfViewer = false;
      localStorage.setItem('useNativePdfViewer', 'false');
    }
    this.clearDragBox();
  }

  public cancelDraft(): void {
    this.draftAnnotation = null;
    this.renderAllPageOverlays();
  }

  public saveDraftAnnotation(): void {
    if (
      !this.draftAnnotation ||
      !this.annotationService ||
      !this.annotationTask?.project?.id ||
      !this.annotationTask?.definition?.id
    ) {
      return;
    }
    const trimmed = this.draftAnnotation.comment.trim();
    if (!trimmed) {
      this.alerts.error('Please enter a comment for this annotation.', 3000);
      return;
    }

    this.isSavingAnnotation = true;
    this.annotationService
      .createAnnotation(this.annotationTask.project.id, this.annotationTask.definition.id, {
        annotationType: this.draftAnnotation.annotationType,
        pageNumber: this.draftAnnotation.pageNumber,
        x: this.draftAnnotation.x,
        y: this.draftAnnotation.y,
        width: this.draftAnnotation.width,
        height: this.draftAnnotation.height,
        rects: this.draftAnnotation.rects,
        selectedText: this.draftAnnotation.selectedText,
        comment: trimmed,
        submissionVersion: this.submissionVersion,
        submissionHistoryId: this.submissionHistoryId,
        fileName: this.annotationFileName,
      })
      .subscribe({
        next: (created) => {
          this.isSavingAnnotation = false;
          this.annotations = [...this.annotations, created];
          this.draftAnnotation = null;
          this.selectedAnnotation = created;
          this.highlightedAnnotationId = created.id;
          this.annotationMode = 'none';
          this.renderAllPageOverlays();
          this.annotationTask.refreshCommentData();
        },
        error: (err) => {
          this.isSavingAnnotation = false;
          const msg = err?.error?.error || err?.message || 'Unable to save annotation.';
          this.alerts.error(msg, 4000);
        },
      });
  }

  public canEditAnnotation(annotation: SubmissionAnnotation): boolean {
    if (!this.canAnnotate || !this.userService?.currentUser) {
      return false;
    }
    return annotation.userId === this.userService.currentUser.id;
  }

  public canDeleteAnnotation(annotation: SubmissionAnnotation): boolean {
    if (!this.canAnnotate) {
      return false;
    }
    if (this.userService?.currentUser?.id === annotation.userId) {
      return true;
    }
    return this.annotationTask?.project?.unit?.currentUserIsStaff ?? false;
  }

  public startEditSelectedAnnotation(): void {
    if (!this.selectedAnnotation) {
      return;
    }
    this.editingAnnotationComment = true;
    this.editCommentText = this.selectedAnnotation.comment;
  }

  public cancelEditSelectedAnnotation(): void {
    this.editingAnnotationComment = false;
    this.editCommentText = '';
  }

  public saveEditedAnnotation(): void {
    if (
      !this.selectedAnnotation ||
      !this.annotationService ||
      !this.annotationTask?.project?.id ||
      !this.annotationTask?.definition?.id
    ) {
      return;
    }
    const trimmed = this.editCommentText.trim();
    if (!trimmed) {
      this.alerts.error('Annotation comment cannot be empty.', 3000);
      return;
    }

    this.isSavingAnnotation = true;
    this.annotationService
      .updateAnnotation(
        this.annotationTask.project.id,
        this.annotationTask.definition.id,
        this.selectedAnnotation.id,
        {comment: trimmed},
      )
      .subscribe({
        next: (updated) => {
          this.isSavingAnnotation = false;
          this.annotations = this.annotations.map((a) => (a.id === updated.id ? updated : a));
          this.selectedAnnotation = updated;
          this.editingAnnotationComment = false;
          this.renderAllPageOverlays();
          this.annotationTask.refreshCommentData();
        },
        error: (err) => {
          this.isSavingAnnotation = false;
          const msg = err?.error?.error || err?.message || 'Unable to update annotation.';
          this.alerts.error(msg, 4000);
        },
      });
  }

  public deleteSelectedAnnotation(): void {
    if (
      !this.selectedAnnotation ||
      !this.annotationService ||
      !this.annotationTask?.project?.id ||
      !this.annotationTask?.definition?.id
    ) {
      return;
    }
    const targetId = this.selectedAnnotation.id;
    this.isSavingAnnotation = true;
    this.annotationService
      .deleteAnnotation(this.annotationTask.project.id, this.annotationTask.definition.id, targetId)
      .subscribe({
        next: () => {
          this.isSavingAnnotation = false;
          this.annotations = this.annotations.filter((a) => a.id !== targetId);
          this.selectedAnnotation = null;
          this.editingAnnotationComment = false;
          this.highlightedAnnotationId = null;
          this.renderAllPageOverlays();
          this.annotationTask.refreshCommentData();
        },
        error: (err) => {
          this.isSavingAnnotation = false;
          const msg = err?.error?.error || err?.message || 'Unable to delete annotation.';
          this.alerts.error(msg, 4000);
        },
      });
  }

  public closeSelectedAnnotation(): void {
    this.selectedAnnotation = null;
    this.editingAnnotationComment = false;
    this.highlightedAnnotationId = null;
    this.renderAllPageOverlays();
  }

  public onPdfSurfaceMouseDown(event: MouseEvent): void {
    if (!this.canAnnotate || this.annotationMode !== 'highlight' || event.button !== 0) {
      return;
    }
    const target = event.target as HTMLElement | null;
    if (!target || target.closest('.df-pin-marker, .df-highlight-rect')) {
      return;
    }
    const pageEl = target.closest('.page[data-page-number]') as HTMLElement | null;
    if (!pageEl) {
      return;
    }
    const pageNumber = Number(pageEl.getAttribute('data-page-number'));
    if (!Number.isInteger(pageNumber) || pageNumber < 1) {
      return;
    }

    this.clearDragBox();
    const boxEl = document.createElement('div');
    boxEl.className = 'df-drag-highlight-box';
    pageEl.appendChild(boxEl);

    this.dragState = {
      pageNumber,
      pageEl,
      startClientX: event.clientX,
      startClientY: event.clientY,
      boxEl,
    };
  }

  public onPdfSurfaceMouseMove(event: MouseEvent): void {
    if (!this.dragState) {
      return;
    }
    const selection = window.getSelection();
    if (selection && !selection.isCollapsed && selection.toString().trim().length > 0) {
      // User is selecting text in the PDF textLayer; hide the area drag box
      this.dragState.boxEl.style.display = 'none';
      return;
    }

    const pageRect = this.dragState.pageEl.getBoundingClientRect();
    const leftPx = Math.min(this.dragState.startClientX, event.clientX) - pageRect.left;
    const topPx = Math.min(this.dragState.startClientY, event.clientY) - pageRect.top;
    const widthPx = Math.abs(event.clientX - this.dragState.startClientX);
    const heightPx = Math.abs(event.clientY - this.dragState.startClientY);

    if (widthPx > 6 && heightPx > 6) {
      this.dragState.boxEl.style.display = 'block';
      this.dragState.boxEl.style.left = `${(this.clamp01(leftPx / pageRect.width) * 100).toFixed(3)}%`;
      this.dragState.boxEl.style.top = `${(this.clamp01(topPx / pageRect.height) * 100).toFixed(3)}%`;
      this.dragState.boxEl.style.width = `${(this.clamp01(widthPx / pageRect.width) * 100).toFixed(3)}%`;
      this.dragState.boxEl.style.height = `${(this.clamp01(heightPx / pageRect.height) * 100).toFixed(3)}%`;
    }
  }

  public onPdfSurfaceMouseUp(event: MouseEvent): void {
    if (!this.canAnnotate || this.annotationMode !== 'highlight') {
      this.clearDragBox();
      return;
    }

    const drag = this.dragState;
    this.clearDragBox();

    const target = event.target as HTMLElement | null;
    const pageEl =
      drag?.pageEl ?? (target?.closest('.page[data-page-number]') as HTMLElement | null);
    if (!pageEl) {
      return;
    }
    const pageNumber = Number(pageEl.getAttribute('data-page-number'));
    if (!Number.isInteger(pageNumber) || pageNumber < 1) {
      return;
    }
    const pageRect = pageEl.getBoundingClientRect();
    if (pageRect.width <= 0 || pageRect.height <= 0) {
      return;
    }

    // Prefer PDF text selection when available
    const selection = window.getSelection();
    if (selection && !selection.isCollapsed && selection.rangeCount > 0) {
      const selectedText = selection.toString().trim();
      if (selectedText.length > 0) {
        const range = selection.getRangeAt(0);
        const clientRects = Array.from(range.getClientRects()).filter(
          (r) => r.width >= 2 && r.height >= 2,
        );
        const normalizedRects: AnnotationRect[] = clientRects.map((r) => ({
          x: this.clamp01((r.left - pageRect.left) / pageRect.width),
          y: this.clamp01((r.top - pageRect.top) / pageRect.height),
          width: this.clamp01(r.width / pageRect.width),
          height: this.clamp01(r.height / pageRect.height),
        }));

        if (normalizedRects.length > 0) {
          const bounds = this.boundingRect(normalizedRects);
          this.selectedAnnotation = null;
          this.editingAnnotationComment = false;
          this.draftAnnotation = {
            annotationType: 'highlight',
            pageNumber,
            x: bounds.x,
            y: bounds.y,
            width: bounds.width,
            height: bounds.height,
            rects: normalizedRects,
            selectedText,
            comment: '',
          };
          selection.removeAllRanges();
          this.renderAllPageOverlays();
          return;
        }
      }
    }

    // Fallback to area rectangle drag highlight
    if (drag) {
      const widthPx = Math.abs(event.clientX - drag.startClientX);
      const heightPx = Math.abs(event.clientY - drag.startClientY);
      if (widthPx >= 10 && heightPx >= 10) {
        const x = this.clamp01(
          (Math.min(drag.startClientX, event.clientX) - pageRect.left) / pageRect.width,
        );
        const y = this.clamp01(
          (Math.min(drag.startClientY, event.clientY) - pageRect.top) / pageRect.height,
        );
        const width = this.clamp01(widthPx / pageRect.width);
        const height = this.clamp01(heightPx / pageRect.height);

        this.selectedAnnotation = null;
        this.editingAnnotationComment = false;
        this.draftAnnotation = {
          annotationType: 'highlight',
          pageNumber,
          x,
          y,
          width,
          height,
          rects: [{x, y, width, height}],
          comment: '',
        };
        this.renderAllPageOverlays();
      }
    }
  }

  public onPdfSurfaceClick(event: MouseEvent): void {
    if (!this.canAnnotate || this.annotationMode !== 'pin') {
      return;
    }
    const target = event.target as HTMLElement | null;
    if (!target || target.closest('.df-pin-marker, .df-highlight-rect')) {
      return;
    }
    const pageEl = target.closest('.page[data-page-number]') as HTMLElement | null;
    if (!pageEl) {
      return;
    }
    const pageNumber = Number(pageEl.getAttribute('data-page-number'));
    if (!Number.isInteger(pageNumber) || pageNumber < 1) {
      return;
    }
    const pageRect = pageEl.getBoundingClientRect();
    if (pageRect.width <= 0 || pageRect.height <= 0) {
      return;
    }

    const x = this.clamp01((event.clientX - pageRect.left) / pageRect.width);
    const y = this.clamp01((event.clientY - pageRect.top) / pageRect.height);

    this.selectedAnnotation = null;
    this.editingAnnotationComment = false;
    this.draftAnnotation = {
      annotationType: 'pin',
      pageNumber,
      x,
      y,
      comment: '',
    };
    this.renderAllPageOverlays();
  }

  public onPageRendered(event: CustomEvent<{pageNumber?: number}> | {pageNumber?: number}): void {
    const pageNum = event instanceof CustomEvent ? event.detail?.pageNumber : event?.pageNumber;
    if (pageNum) {
      this.renderPageOverlay(pageNum);
    } else {
      this.renderAllPageOverlays();
    }
  }

  private renderAllPageOverlays(): void {
    const pages = this.elementRef.nativeElement.querySelectorAll('.page[data-page-number]');
    pages.forEach((pageEl) => {
      const pageNum = Number(pageEl.getAttribute('data-page-number'));
      if (Number.isInteger(pageNum) && pageNum >= 1) {
        this.renderPageOverlay(pageNum);
      }
    });
  }

  private renderPageOverlay(pageNum: number): void {
    const pageEl = this.elementRef.nativeElement.querySelector(
      `.page[data-page-number="${pageNum}"]`,
    ) as HTMLElement | null;
    if (!pageEl) {
      return;
    }

    let layer = pageEl.querySelector('.df-annotation-layer') as HTMLElement | null;
    if (!layer) {
      layer = document.createElement('div');
      layer.className = 'df-annotation-layer';
      pageEl.appendChild(layer);
    }
    layer.innerHTML = '';

    const pageAnnotations = this.annotations.filter((a) => a.pageNumber === pageNum);
    pageAnnotations.forEach((ann, idx) => {
      const isActive =
        this.selectedAnnotation?.id === ann.id || this.highlightedAnnotationId === ann.id;
      if (ann.annotationType === 'highlight') {
        const rects =
          ann.rects && ann.rects.length > 0
            ? ann.rects
            : [
                {
                  x: ann.x,
                  y: ann.y,
                  width: ann.width ?? 0.1,
                  height: ann.height ?? 0.03,
                },
              ];
        rects.forEach((rect) => {
          const rectEl = document.createElement('div');
          rectEl.className = `df-highlight-rect${isActive ? ' df-annotation-active' : ''}`;
          rectEl.style.left = `${(rect.x * 100).toFixed(3)}%`;
          rectEl.style.top = `${(rect.y * 100).toFixed(3)}%`;
          rectEl.style.width = `${(rect.width * 100).toFixed(3)}%`;
          rectEl.style.height = `${(rect.height * 100).toFixed(3)}%`;
          rectEl.title = ann.comment;
          rectEl.addEventListener('click', (e) => {
            e.stopPropagation();
            this.selectAnnotation(ann);
          });
          layer.appendChild(rectEl);
        });
      } else {
        const pinEl = document.createElement('button');
        pinEl.type = 'button';
        pinEl.className = `df-pin-marker${isActive ? ' df-annotation-active' : ''}`;
        pinEl.style.left = `${(ann.x * 100).toFixed(3)}%`;
        pinEl.style.top = `${(ann.y * 100).toFixed(3)}%`;
        pinEl.textContent = String(idx + 1);
        pinEl.title = ann.comment;
        pinEl.setAttribute('aria-label', `Annotation ${idx + 1}: ${ann.comment}`);
        pinEl.addEventListener('click', (e) => {
          e.stopPropagation();
          this.selectAnnotation(ann);
        });
        layer.appendChild(pinEl);
      }
    });

    if (this.draftAnnotation && this.draftAnnotation.pageNumber === pageNum) {
      if (this.draftAnnotation.annotationType === 'pin') {
        const draftPin = document.createElement('div');
        draftPin.className = 'df-pin-marker df-annotation-draft';
        draftPin.style.left = `${(this.draftAnnotation.x * 100).toFixed(3)}%`;
        draftPin.style.top = `${(this.draftAnnotation.y * 100).toFixed(3)}%`;
        draftPin.textContent = '+';
        layer.appendChild(draftPin);
      } else {
        const rects = this.draftAnnotation.rects ?? [
          {
            x: this.draftAnnotation.x,
            y: this.draftAnnotation.y,
            width: this.draftAnnotation.width ?? 0.1,
            height: this.draftAnnotation.height ?? 0.03,
          },
        ];
        rects.forEach((rect) => {
          const draftRect = document.createElement('div');
          draftRect.className = 'df-highlight-rect df-annotation-draft';
          draftRect.style.left = `${(rect.x * 100).toFixed(3)}%`;
          draftRect.style.top = `${(rect.y * 100).toFixed(3)}%`;
          draftRect.style.width = `${(rect.width * 100).toFixed(3)}%`;
          draftRect.style.height = `${(rect.height * 100).toFixed(3)}%`;
          layer.appendChild(draftRect);
        });
      }
    }
  }

  private selectAnnotation(ann: SubmissionAnnotation): void {
    this.draftAnnotation = null;
    this.selectedAnnotation = ann;
    this.highlightedAnnotationId = ann.id;
    this.editingAnnotationComment = false;
    this.renderAllPageOverlays();
  }

  private clearDragBox(): void {
    if (this.dragState?.boxEl?.parentNode) {
      this.dragState.boxEl.parentNode.removeChild(this.dragState.boxEl);
    }
    this.dragState = null;
  }

  private clamp01(value: number): number {
    return Math.min(Math.max(value, 0), 1);
  }

  private boundingRect(rects: AnnotationRect[]): AnnotationRect {
    const minX = Math.min(...rects.map((r) => r.x));
    const minY = Math.min(...rects.map((r) => r.y));
    const maxX = Math.max(...rects.map((r) => r.x + r.width));
    const maxY = Math.max(...rects.map((r) => r.y + r.height));
    return {
      x: minX,
      y: minY,
      width: this.clamp01(maxX - minX),
      height: this.clamp01(maxY - minY),
    };
  }

  searchPdf(stringToSearch: string): void {
    this.pdfComponent.eventBus.dispatch('find', {
      query: stringToSearch,
      type: 'again',
      caseSensitive: false,
      findPrevious: undefined,
      highlightAll: true,
      phraseSearch: true,
    });
  }

  scrollToPage(pageNumber: number) {
    if (
      Number.isInteger(pageNumber) &&
      pageNumber >= 1 &&
      this.pdfComponent?.pdfViewer &&
      pageNumber <= this.pdfComponent.pdfViewer.pagesCount
    ) {
      this.pdfComponent.pdfViewer.scrollPageIntoView({
        pageNumber,
      });
    }
  }

  public zoomIn() {
    if (this.zoomValue < this.ZOOM_MAX) {
      this.zoomValue += 0.1;
      localStorage.setItem('pdfViewerZoom', this.zoomValue.toString());
    }
  }
  public zoomOut() {
    if (this.zoomValue > this.ZOOM_MIN) {
      this.zoomValue -= 0.1;
      localStorage.setItem('pdfViewerZoom', this.zoomValue.toString());
    }
  }

  public downloadPdf() {
    this.fileDownloader.downloadBlobToFile(this.pdfBlobUrl, 'displayed-pdf.pdf');
  }

  public toggleNativePdfViewer() {
    this.useNativePdfViewer = !this.useNativePdfViewer;
    localStorage.setItem('useNativePdfViewer', this.useNativePdfViewer.toString());
  }

  private downloadBlob(downloadUrl: string): void {
    this.fileDownloader.downloadBlob(
      downloadUrl,
      (url: string, _response: HttpResponse<Blob>) => {
        if (downloadUrl !== this._pdfUrl) {
          this.fileDownloader.releaseBlob(url);
          return;
        }
        this.pdfBlobUrl = url;
      },
      (error: unknown) => {
        this.alerts.error(`Error downloading PDF. ${error}`, 6000);
      },
    );
  }

  onLoaded(event: PDFDocumentProxy) {
    this.loaded = true;
    window.dispatchEvent(new Event('resize'));
    this.pdfTotalPages = event.numPages;
  }

  onTextLayerRendered() {
    this.renderAllPageOverlays();
    if (this.pdfHasRendered) {
      return;
    }
    this.pdfHasRendered = true;
    setTimeout(() => {
      if (
        this.startPage &&
        this.startPage > 1 &&
        this.pdfTotalPages &&
        this.startPage <= this.pdfTotalPages
      ) {
        this.pageNumber = Number(this.startPage);
      }
      this.renderAllPageOverlays();
    });
  }
}
