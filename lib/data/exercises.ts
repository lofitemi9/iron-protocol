import type { MuscleGroup } from '../types'

export interface ExerciseTemplate {
  name: string
  muscleGroup: MuscleGroup
  defaultSets: number
  defaultReps: number
  defaultWeight: number
}

export const exerciseTemplates: ExerciseTemplate[] = [
  // Chest
  { name: 'Bench Press', muscleGroup: 'chest', defaultSets: 4, defaultReps: 8, defaultWeight: 60 },
  { name: 'Incline Dumbbell Press', muscleGroup: 'chest', defaultSets: 3, defaultReps: 10, defaultWeight: 24 },
  { name: 'Push-Ups', muscleGroup: 'chest', defaultSets: 3, defaultReps: 15, defaultWeight: 0 },
  { name: 'Cable Fly', muscleGroup: 'chest', defaultSets: 3, defaultReps: 12, defaultWeight: 15 },
  { name: 'Dips', muscleGroup: 'chest', defaultSets: 3, defaultReps: 12, defaultWeight: 0 },
  // Back
  { name: 'Deadlift', muscleGroup: 'back', defaultSets: 4, defaultReps: 5, defaultWeight: 80 },
  { name: 'Pull-Ups', muscleGroup: 'back', defaultSets: 4, defaultReps: 8, defaultWeight: 0 },
  { name: 'Barbell Row', muscleGroup: 'back', defaultSets: 4, defaultReps: 8, defaultWeight: 60 },
  { name: 'Lat Pulldown', muscleGroup: 'back', defaultSets: 3, defaultReps: 10, defaultWeight: 55 },
  { name: 'Seated Cable Row', muscleGroup: 'back', defaultSets: 3, defaultReps: 12, defaultWeight: 50 },
  // Shoulders
  { name: 'Overhead Press', muscleGroup: 'shoulders', defaultSets: 4, defaultReps: 8, defaultWeight: 40 },
  { name: 'Lateral Raise', muscleGroup: 'shoulders', defaultSets: 3, defaultReps: 15, defaultWeight: 10 },
  { name: 'Face Pull', muscleGroup: 'shoulders', defaultSets: 3, defaultReps: 15, defaultWeight: 20 },
  { name: 'Front Raise', muscleGroup: 'shoulders', defaultSets: 3, defaultReps: 12, defaultWeight: 10 },
  // Arms
  { name: 'Barbell Curl', muscleGroup: 'arms', defaultSets: 3, defaultReps: 10, defaultWeight: 30 },
  { name: 'Tricep Pushdown', muscleGroup: 'arms', defaultSets: 3, defaultReps: 12, defaultWeight: 25 },
  { name: 'Hammer Curl', muscleGroup: 'arms', defaultSets: 3, defaultReps: 12, defaultWeight: 16 },
  { name: 'Skull Crushers', muscleGroup: 'arms', defaultSets: 3, defaultReps: 10, defaultWeight: 30 },
  // Legs
  { name: 'Squat', muscleGroup: 'legs', defaultSets: 4, defaultReps: 8, defaultWeight: 80 },
  { name: 'Romanian Deadlift', muscleGroup: 'legs', defaultSets: 3, defaultReps: 10, defaultWeight: 60 },
  { name: 'Leg Press', muscleGroup: 'legs', defaultSets: 3, defaultReps: 12, defaultWeight: 120 },
  { name: 'Leg Curl', muscleGroup: 'legs', defaultSets: 3, defaultReps: 12, defaultWeight: 40 },
  { name: 'Calf Raise', muscleGroup: 'legs', defaultSets: 4, defaultReps: 15, defaultWeight: 50 },
  { name: 'Bulgarian Split Squat', muscleGroup: 'legs', defaultSets: 3, defaultReps: 10, defaultWeight: 20 },
  // Core
  { name: 'Plank', muscleGroup: 'core', defaultSets: 3, defaultReps: 60, defaultWeight: 0 },
  { name: 'Cable Crunch', muscleGroup: 'core', defaultSets: 3, defaultReps: 15, defaultWeight: 30 },
  { name: 'Hanging Leg Raise', muscleGroup: 'core', defaultSets: 3, defaultReps: 12, defaultWeight: 0 },
  { name: 'Ab Wheel Rollout', muscleGroup: 'core', defaultSets: 3, defaultReps: 10, defaultWeight: 0 },
  // Cardio
  { name: 'Running (min)', muscleGroup: 'cardio', defaultSets: 1, defaultReps: 30, defaultWeight: 0 },
  { name: 'Cycling (min)', muscleGroup: 'cardio', defaultSets: 1, defaultReps: 20, defaultWeight: 0 },
  { name: 'Jump Rope (min)', muscleGroup: 'cardio', defaultSets: 3, defaultReps: 5, defaultWeight: 0 },
]

export const workoutTemplates = [
  {
    name: 'Push Day (Chest / Shoulders / Triceps)',
    exercises: ['Bench Press', 'Overhead Press', 'Incline Dumbbell Press', 'Lateral Raise', 'Tricep Pushdown', 'Cable Fly'],
  },
  {
    name: 'Pull Day (Back / Biceps)',
    exercises: ['Deadlift', 'Pull-Ups', 'Barbell Row', 'Lat Pulldown', 'Barbell Curl', 'Face Pull'],
  },
  {
    name: 'Leg Day',
    exercises: ['Squat', 'Romanian Deadlift', 'Leg Press', 'Leg Curl', 'Bulgarian Split Squat', 'Calf Raise'],
  },
  {
    name: 'Upper Body',
    exercises: ['Bench Press', 'Barbell Row', 'Overhead Press', 'Pull-Ups', 'Barbell Curl', 'Tricep Pushdown'],
  },
  {
    name: 'Core & Cardio',
    exercises: ['Plank', 'Hanging Leg Raise', 'Cable Crunch', 'Ab Wheel Rollout', 'Running (min)'],
  },
]

export const muscleGroupColors: Record<MuscleGroup, string> = {
  chest: '#C2714F',
  back: '#6B7C5C',
  shoulders: '#B8962E',
  arms: '#D4896A',
  legs: '#4A3020',
  core: '#8B9E72',
  cardio: '#A85C3A',
  full_body: '#2C1810',
}
