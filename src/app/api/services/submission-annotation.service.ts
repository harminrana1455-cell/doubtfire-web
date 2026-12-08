import {HttpClient, HttpParams} from '@angular/common/http';
import {Injectable} from '@angular/core';
import {Observable, Subject} from 'rxjs';
import {map} from 'rxjs/operators';
import API_URL from 'src/app/config/constants/apiUrl';
import {
  AnnotationRect,
  CreateSubmissionAnnotationRequest,
  SubmissionAnnotation,
  SubmissionAnnotationType,
  TaskCommentAnnotationSummary,
  UpdateSubmissionAnnotationRequest,
} from '../models/submission-annotation/submission-annotation';

export interface AnnotationFocusEvent {
  taskId: number;
  annotationId: number;
  pageNumber: number;
}

export function mapAnnotationRects(raw: unknown): AnnotationRect[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw
    .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
    .map((rect) => ({
      x: Number(rect['x'] ?? 0),
      y: Number(rect['y'] ?? 0),
      width: Number(rect['width'] ?? 0),
      height: Number(rect['height'] ?? 0),
    }));
}

export function mapTaskCommentAnnotationSummary(
  raw: Record<string, unknown> | null | undefined,
): TaskCommentAnnotationSummary | undefined {
  if (!raw || typeof raw !== 'object') {
    return undefined;
  }
  return {
    id: Number(raw['id']),
    annotationType: (raw['annotation_type'] ?? raw['annotationType']) as SubmissionAnnotationType,
    pageNumber: Number(raw['page_number'] ?? raw['pageNumber']),
    x: Number(raw['x'] ?? 0),
    y: Number(raw['y'] ?? 0),
    width: raw['width'] != null ? Number(raw['width']) : undefined,
    height: raw['height'] != null ? Number(raw['height']) : undefined,
    rects: mapAnnotationRects(raw['rects']),
    submissionVersion: String(raw['submission_version'] ?? raw['submissionVersion'] ?? 'current'),
    fileName: (raw['file_name'] ?? raw['fileName']) as string | undefined,
    selectedText: (raw['selected_text'] ?? raw['selectedText']) as string | undefined,
    color: raw['color'] as string | undefined,
  };
}

export function mapSubmissionAnnotation(raw: Record<string, unknown>): SubmissionAnnotation {
  const rawAuthor = raw['author'] as Record<string, unknown> | undefined;
  return {
    id: Number(raw['id']),
    taskId: Number(raw['task_id'] ?? raw['taskId']),
    userId: Number(raw['user_id'] ?? raw['userId']),
    submissionHistoryId:
      raw['submission_history_id'] != null ? Number(raw['submission_history_id']) : undefined,
    submissionVersion: String(raw['submission_version'] ?? raw['submissionVersion'] ?? 'current'),
    fileName: (raw['file_name'] ?? raw['fileName']) as string | undefined,
    annotationType: (raw['annotation_type'] ?? raw['annotationType']) as SubmissionAnnotationType,
    pageNumber: Number(raw['page_number'] ?? raw['pageNumber']),
    x: Number(raw['x'] ?? 0),
    y: Number(raw['y'] ?? 0),
    width: raw['width'] != null ? Number(raw['width']) : undefined,
    height: raw['height'] != null ? Number(raw['height']) : undefined,
    rects: mapAnnotationRects(raw['rects']),
    selectedText: (raw['selected_text'] ?? raw['selectedText']) as string | undefined,
    color: raw['color'] as string | undefined,
    commentId: raw['comment_id'] != null ? Number(raw['comment_id']) : undefined,
    comment: String(raw['comment'] ?? ''),
    author: rawAuthor
      ? {
          id: Number(rawAuthor['id']),
          firstName: String(rawAuthor['first_name'] ?? rawAuthor['firstName'] ?? ''),
          lastName: String(rawAuthor['last_name'] ?? rawAuthor['lastName'] ?? ''),
          email: String(rawAuthor['email'] ?? ''),
        }
      : undefined,
    createdAt: (raw['created_at'] ?? raw['createdAt']) as string | undefined,
    updatedAt: (raw['updated_at'] ?? raw['updatedAt']) as string | undefined,
  };
}

@Injectable()
export class SubmissionAnnotationService {
  public readonly focusAnnotation$: Subject<AnnotationFocusEvent> = new Subject();
  public readonly annotationsChanged$: Subject<{taskId: number}> = new Subject();

  constructor(private http: HttpClient) {}

  private baseUrl(projectId: number, taskDefinitionId: number): string {
    return `${API_URL}/projects/${projectId}/task_def_id/${taskDefinitionId}/annotations`;
  }

  public getAnnotations(
    projectId: number,
    taskDefinitionId: number,
    options?: {submissionVersion?: string; fileName?: string; allVersions?: boolean},
  ): Observable<SubmissionAnnotation[]> {
    let params = new HttpParams();
    if (options?.submissionVersion) {
      params = params.set('submission_version', options.submissionVersion);
    }
    if (options?.fileName) {
      params = params.set('file_name', options.fileName);
    }
    if (options?.allVersions) {
      params = params.set('all_versions', 'true');
    }

    return this.http
      .get<Record<string, unknown>[]>(this.baseUrl(projectId, taskDefinitionId), {params})
      .pipe(map((items) => (Array.isArray(items) ? items.map(mapSubmissionAnnotation) : [])));
  }

  public createAnnotation(
    projectId: number,
    taskDefinitionId: number,
    payload: CreateSubmissionAnnotationRequest,
  ): Observable<SubmissionAnnotation> {
    const body = {
      annotation_type: payload.annotationType,
      page_number: payload.pageNumber,
      x: payload.x,
      y: payload.y,
      width: payload.width,
      height: payload.height,
      rects: payload.rects,
      selected_text: payload.selectedText,
      color: payload.color,
      comment: payload.comment,
      submission_version: payload.submissionVersion,
      submission_history_id: payload.submissionHistoryId,
      file_name: payload.fileName,
    };

    return this.http
      .post<Record<string, unknown>>(this.baseUrl(projectId, taskDefinitionId), body)
      .pipe(map(mapSubmissionAnnotation));
  }

  public updateAnnotation(
    projectId: number,
    taskDefinitionId: number,
    annotationId: number,
    payload: UpdateSubmissionAnnotationRequest,
  ): Observable<SubmissionAnnotation> {
    const body: Record<string, unknown> = {};
    if (payload.comment !== undefined) {
      body['comment'] = payload.comment;
    }
    if (payload.pageNumber !== undefined) {
      body['page_number'] = payload.pageNumber;
    }
    if (payload.x !== undefined) {
      body['x'] = payload.x;
    }
    if (payload.y !== undefined) {
      body['y'] = payload.y;
    }
    if (payload.width !== undefined) {
      body['width'] = payload.width;
    }
    if (payload.height !== undefined) {
      body['height'] = payload.height;
    }
    if (payload.rects !== undefined) {
      body['rects'] = payload.rects;
    }
    if (payload.selectedText !== undefined) {
      body['selected_text'] = payload.selectedText;
    }
    if (payload.color !== undefined) {
      body['color'] = payload.color;
    }

    return this.http
      .put<Record<string, unknown>>(
        `${this.baseUrl(projectId, taskDefinitionId)}/${annotationId}`,
        body,
      )
      .pipe(map(mapSubmissionAnnotation));
  }

  public deleteAnnotation(
    projectId: number,
    taskDefinitionId: number,
    annotationId: number,
  ): Observable<{deleted: boolean; id: number}> {
    return this.http.delete<{deleted: boolean; id: number}>(
      `${this.baseUrl(projectId, taskDefinitionId)}/${annotationId}`,
    );
  }
}
