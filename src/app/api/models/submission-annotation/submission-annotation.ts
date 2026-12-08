export type SubmissionAnnotationType = 'pin' | 'highlight';

export interface AnnotationRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SubmissionAnnotationAuthor {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
}

export interface TaskCommentAnnotationSummary {
  id: number;
  annotationType: SubmissionAnnotationType;
  pageNumber: number;
  x: number;
  y: number;
  width?: number;
  height?: number;
  rects: AnnotationRect[];
  submissionVersion: string;
  fileName?: string;
  selectedText?: string;
  color?: string;
}

export interface SubmissionAnnotation {
  id: number;
  taskId: number;
  userId: number;
  submissionHistoryId?: number;
  submissionVersion: string;
  fileName?: string;
  annotationType: SubmissionAnnotationType;
  pageNumber: number;
  x: number;
  y: number;
  width?: number;
  height?: number;
  rects: AnnotationRect[];
  selectedText?: string;
  color?: string;
  commentId?: number;
  comment: string;
  author?: SubmissionAnnotationAuthor;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateSubmissionAnnotationRequest {
  annotationType: SubmissionAnnotationType;
  pageNumber: number;
  x: number;
  y: number;
  comment: string;
  width?: number;
  height?: number;
  rects?: AnnotationRect[];
  selectedText?: string;
  color?: string;
  submissionVersion?: string;
  submissionHistoryId?: number;
  fileName?: string;
}

export interface UpdateSubmissionAnnotationRequest {
  comment?: string;
  pageNumber?: number;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  rects?: AnnotationRect[];
  selectedText?: string;
  color?: string;
}
