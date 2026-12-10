import { api } from '@/lib/api-client';
import type { TeacherFeedbackDto } from 'dtos';

class TeacherFeedbackService {
  readonly baseUrl = '/api/teacher-feedback';

  async getAllFeedback(): Promise<TeacherFeedbackDto[]> {
    const response = await api.get<TeacherFeedbackDto[]>(this.baseUrl);
    return response.data;
  }
}

export const teacherFeedbackService = new TeacherFeedbackService();
