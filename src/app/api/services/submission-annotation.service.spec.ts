import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {provideHttpClient} from '@angular/common/http';
import {HttpTestingController, provideHttpClientTesting} from '@angular/common/http/testing';
import {TestBed} from '@angular/core/testing';
import API_URL from 'src/app/config/constants/apiUrl';
import {SubmissionAnnotationService} from './submission-annotation.service';

describe('SubmissionAnnotationService', () => {
  let service: SubmissionAnnotationService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [SubmissionAnnotationService, provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(SubmissionAnnotationService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('fetches and maps annotations for a task', () => {
    let result: unknown[] = [];
    service.getAnnotations(10, 20, {submissionVersion: '2026-06-01'}).subscribe((items) => {
      result = items;
    });

    const req = httpMock.expectOne(
      `${API_URL}/projects/10/task_def_id/20/annotations?submission_version=2026-06-01`,
    );
    expect(req.request.method).toBe('GET');
    req.flush([
      {
        id: 1,
        task_id: 5,
        user_id: 9,
        submission_version: '2026-06-01',
        annotation_type: 'pin',
        page_number: 2,
        x: 0.4,
        y: 0.6,
        rects: [],
        comment_id: 77,
        comment: 'Check step 2',
      },
    ]);

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      id: 1,
      taskId: 5,
      annotationType: 'pin',
      pageNumber: 2,
      commentId: 77,
      comment: 'Check step 2',
    });
  });

  it('creates, updates, and deletes an annotation', () => {
    service
      .createAnnotation(10, 20, {
        annotationType: 'highlight',
        pageNumber: 1,
        x: 0.1,
        y: 0.2,
        width: 0.5,
        height: 0.04,
        rects: [{x: 0.1, y: 0.2, width: 0.5, height: 0.04}],
        selectedText: 'Sample text',
        comment: 'Nice point',
      })
      .subscribe();

    const createReq = httpMock.expectOne(`${API_URL}/projects/10/task_def_id/20/annotations`);
    expect(createReq.request.method).toBe('POST');
    expect(createReq.request.body).toMatchObject({
      annotation_type: 'highlight',
      page_number: 1,
      comment: 'Nice point',
    });
    createReq.flush({id: 3, task_id: 5, user_id: 9, annotation_type: 'highlight', page_number: 1});

    service.updateAnnotation(10, 20, 3, {comment: 'Updated comment'}).subscribe();
    const updateReq = httpMock.expectOne(`${API_URL}/projects/10/task_def_id/20/annotations/3`);
    expect(updateReq.request.method).toBe('PUT');
    expect(updateReq.request.body).toEqual({comment: 'Updated comment'});
    updateReq.flush({id: 3, task_id: 5, user_id: 9, comment: 'Updated comment'});

    service.deleteAnnotation(10, 20, 3).subscribe();
    const deleteReq = httpMock.expectOne(`${API_URL}/projects/10/task_def_id/20/annotations/3`);
    expect(deleteReq.request.method).toBe('DELETE');
    deleteReq.flush({deleted: true, id: 3});
  });
});
