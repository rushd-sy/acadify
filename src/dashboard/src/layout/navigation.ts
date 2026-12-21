import {
  BookOpen,
  FileText,
  Home,
  Layers3,
  MessageSquare,
  Users,
} from 'lucide-react';

export const NAVBAR_ELEMENTS = [
  { name: 'navigation.home', path: '/home', icon: Home },
  { name: 'navigation.students', path: '/students', icon: Users },
  { name: 'navigation.teachers', path: '/teachers', icon: Users },
  { name: 'navigation.curriculums', path: '/curriculums', icon: BookOpen },
  { name: 'navigation.sections', path: '/sections', icon: Layers3 },
  { name: 'navigation.grades', path: '/grades', icon: BookOpen },
  { name: 'navigation.exams', path: '/exams', icon: FileText },
  {
    name: 'navigation.teacherFeedback',
    path: '/teacher-feedback',
    icon: MessageSquare,
  },
];
