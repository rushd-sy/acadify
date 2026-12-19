import { api } from '@/lib/api-client';
import type { CreateTeacherFeedbackDto, TeacherFeedbackDto } from 'dtos';

export type CreateTeacherFeedbackPayload = Pick<
  CreateTeacherFeedbackDto,
  'studentId' | 'summary'
> & {
  curriculumId?: number;
};

class TeacherFeedbackService {
  readonly baseUrl = '/api/teacher-feedback';

  async getAllFeedback(): Promise<TeacherFeedbackDto[]> {
    const response = await api.get<TeacherFeedbackDto[]>(this.baseUrl);
    return response.data;
  }

  async createFeedback(
    payload: CreateTeacherFeedbackPayload,
  ): Promise<TeacherFeedbackDto> {
    const response = await api.post<TeacherFeedbackDto>(this.baseUrl, payload);
    return response.data;
  }
}

export const teacherFeedbackService = new TeacherFeedbackService();
