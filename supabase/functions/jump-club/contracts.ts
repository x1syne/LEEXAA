export type Role = 'athlete' | 'admin';
export type JumpMethod = 'reach' | 'flight';
export type JumpType = 'standing' | 'approach';

export interface Profile {
  id: string;
  displayName: string;
  role: Role;
  standingReachCm: number | null;
  baselineTouchCm: number | null;
  targetTouchCm: number | null;
  timezone: string;
}

export interface JumpInput {
  method: JumpMethod;
  jumpType: JumpType;
  standingReachCm?: number;
  jumpTouchCm?: number;
  flightTimeS?: number;
  note: string;
}

export interface JumpAttempt extends JumpInput {
  id: string;
  occurredAt: string;
  heightCm: number;
  calculationVersion: string;
  protocol: string;
}

export interface ExerciseVersion {
  id: string;
  exerciseId: string;
  version: number;
  title: string;
  category: 'strength' | 'jump' | 'mobility';
  cues: string;
  mediaId: string | null;
  publishedAt: string | null;
}

export interface Exercise {
  id: string;
  archived: boolean;
  current: ExerciseVersion;
}

export type ExerciseDraft = Pick<ExerciseVersion, 'title' | 'category' | 'cues' | 'mediaId'>;

export interface MediaAsset {
  id: string;
  filename: string;
  mimeType: string;
  bytes: number;
  createdAt: string;
}

export interface PlannedExercise {
  exerciseVersionId: string;
  title: string;
  sets: number;
  reps: number;
  restS: number;
  cues: string;
  mediaId: string | null;
}

export interface TrainingPlan {
  id: string;
  title: string;
  description: string;
  version: number;
  exercises: PlannedExercise[];
}

export interface PerformedSet {
  exerciseVersionId: string;
  setIndex: number;
  reps: number;
  loadKg: number;
}

export interface WorkoutInput {
  id: string;
  planId: string;
  planVersion: number;
  sets: PerformedSet[];
  note: string;
  rpe: number;
}

export interface Workout extends WorkoutInput {
  completedAt: string;
  planTitle: string;
  volumeKgReps: number;
}

export interface Bootstrap {
  profile: Profile;
  attempts: JumpAttempt[];
  workouts: Workout[];
  plans: TrainingPlan[];
  aiAvailable: boolean;
}

export interface AppData extends Bootstrap {
  exercises: Exercise[];
  media: MediaAsset[];
}
