import { api } from '../lib/api-client';

import type {
  SectionDto,
  CreateSectionDto,
  UpdateSectionDto,
  AddStudentToSectionDto,
  AddTeacherToSectionDto,
} from 'dtos';

class SectionService {
  private readonly baseUrl = '/api/sections';

  async getAllSections(): Promise<SectionDto[]> {
    const response = await api.get<SectionDto[]>(this.baseUrl);
    return response.data;
  }

  async createSection(data: CreateSectionDto): Promise<SectionDto> {
    const response = await api.post<SectionDto>(this.baseUrl, data);
    return response.data;
  }

  async getSectionById(id: number): Promise<SectionDto> {
    const response = await api.get<SectionDto>(`${this.baseUrl}/${id}`);
    return response.data;
  }

  async updateSection(
    id: number,
    updateSection: UpdateSectionDto,
  ): Promise<SectionDto> {
    const response = await api.put<SectionDto>(
      `${this.baseUrl}/${id}`,
      updateSection,
    );

    return response.data;
  }

  async addStudentToSection(
    sectionId: number,
    data: AddStudentToSectionDto,
  ): Promise<void> {
    await api.post(`${this.baseUrl}/${sectionId}/students`, data);
  }

  async removeStudentFromSection(
    sectionId: number,
    studentId: number,
  ): Promise<void> {
    await api.delete(`${this.baseUrl}/${sectionId}/students/${studentId}`);
  }

  async addTeacherToSection(
    sectionId: number,
    data: AddTeacherToSectionDto,
  ): Promise<void> {
    await api.post(`${this.baseUrl}/${sectionId}/teachers`, data);
  }

  async removeTeacherFromSection(
    sectionId: number,
    teacherId: number,
    curriculumId: number,
  ): Promise<void> {
    await api.delete(
      `${this.baseUrl}/${sectionId}/teachers/${teacherId}/${curriculumId}`,
    );
  }

  async deleteSection(id: number): Promise<void> {
    await api.delete(`${this.baseUrl}/${id}`);
  }
}

export const sectionService = new SectionService();
