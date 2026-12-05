import { api } from '../lib/api-client';
import type {
  ExamDto,
  CreateExamDto,
  UpdateExamDto,
  ExamSectionDto,
  AssignSectionsDto,
} from 'dtos';

class ExamService {
  private readonly baseUrl = '/api/exams';

  async getAllExams(): Promise<ExamDto[]> {
    const response = await api.get<ExamDto[]>(this.baseUrl);
    return response.data;
  }

  async getExamById(id: number): Promise<ExamDto> {
    const response = await api.get<ExamDto>(`${this.baseUrl}/${id}`);
    return response.data;
  }

  async createExam(data: CreateExamDto): Promise<ExamDto> {
    const response = await api.post<ExamDto>(this.baseUrl, data);
    return response.data;
  }

  async updateExamById(id: number, data: UpdateExamDto): Promise<ExamDto> {
    const response = await api.put<ExamDto>(`${this.baseUrl}/${id}`, data);
    return response.data;
  }

  async deleteExamById(id: number): Promise<void> {
    const response = await api.delete(`${this.baseUrl}/${id}`);
    return response.data;
  }

  async getAssignedSections(examId: number): Promise<ExamSectionDto[]> {
    const response = await api.get<ExamSectionDto[]>(
      `${this.baseUrl}/${examId}/sections`,
    );
    return response.data;
  }

  async assignSections(
    examId: number,
    data: AssignSectionsDto,
  ): Promise<ExamSectionDto[]> {
    const response = await api.post<ExamSectionDto[]>(
      `${this.baseUrl}/${examId}/sections`,
      data,
    );

    return response.data;
  }

  async removeSectionFromExam(
    examId: number,
    sectionId: number,
  ): Promise<void> {
    await api.delete(`${this.baseUrl}/${examId}/sections/${sectionId}`);
  }
}

export const examService = new ExamService();
