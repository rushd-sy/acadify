import { api } from '@/lib/api-client';
import type {
  CreateTeacherFeedbackDto,
  TeacherFeedbackDto,
  UpdateFeedbackDto,
} from 'dtos';

class TeacherFeedbackService {
  readonly baseUrl = '/api/teacher-feedback';

  async getAllFeedback(): Promise<TeacherFeedbackDto[]> {
    const response = await api.get<TeacherFeedbackDto[]>(this.baseUrl);
    return response.data;
  }

  async getFeedbackById(id: number): Promise<TeacherFeedbackDto> {
    const response = await api.get<TeacherFeedbackDto>(`${this.baseUrl}/${id}`);
    return response.data;
  }

  async createFeedback(
    payload: CreateTeacherFeedbackDto,
  ): Promise<TeacherFeedbackDto> {
    const response = await api.post<TeacherFeedbackDto>(this.baseUrl, payload);
    return response.data;
  }

  async updateFeedback(
    id: number,
    payload: UpdateFeedbackDto,
  ): Promise<TeacherFeedbackDto> {
    const response = await api.put<TeacherFeedbackDto>(
      `${this.baseUrl}/${id}`,
      payload,
    );
    return response.data;
  }

  async deleteFeedback(id: number): Promise<void> {
    await api.delete(`${this.baseUrl}/${id}`);
  }
}

export const teacherFeedbackService = new TeacherFeedbackService();
