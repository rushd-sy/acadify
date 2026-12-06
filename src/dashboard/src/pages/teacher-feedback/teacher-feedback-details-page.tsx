import { useNavigate } from 'react-router-dom';

import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { useNumericParam } from '@/hooks/use-numeric-param';

export default function TeacherFeedbackDetailsPage() {
  const navigate = useNavigate();
  const feedbackId = useNumericParam('id');

  if (!feedbackId) {
    return (
      <div className="mt-20 text-center text-2xl text-red-600">
        Invalid feedback ID.
      </div>
    );
  }

  return (
    <div className="w-full min-h-screen bg-white p-8">
      <Card className="border-0 shadow-none">
        <CardHeader className="border-b bg-white pb-6 px-0">
          <CardTitle className="mx-auto text-2xl font-bold">
            Teacher Feedback Details
          </CardTitle>
        </CardHeader>

        <CardContent className="pt-10 px-0">
          <div className="mx-auto w-full max-w-3xl text-center text-sm text-muted-foreground">
            Details view for feedback #{feedbackId} is ready for implementation.
          </div>
        </CardContent>

        <CardFooter className="flex justify-end gap-3 border-t bg-gray-50/50 pt-6">
          <Button
            variant="secondary"
            onClick={() => navigate('/teacher-feedback')}
          >
            Back
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}
