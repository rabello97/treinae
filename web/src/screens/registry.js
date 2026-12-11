// Registro de telas. Os nomes são os mesmos usados em ?tela= (veja main.jsx).
import Hoje from './abas/Hoje';
import Treinos, { Library, Exercise, EditWorkout, EditPlan } from './abas/Treinos';
import Alimentacao, { MealAdd, MealWeek, FoodSheet, MealPhoto } from './abas/Alimentacao';
import Progresso, { History, Session, Records } from './abas/Progresso';
import { Measurements, MeasureAdd } from './abas/Medidas';
import { DietInterview, MealPlan, MealSwapSheet, Shopping } from './abas/Cardapio';
import Workout, { WorkoutReview } from './treino/Workout';
import ExecCover from './treino/Exec';
import FinishCover from './treino/Finish';
import { RestSheet, SwapSheet, CoachSheet, PainSheet, SetEditSheet } from './treino/Sheets';
import { Splash, Welcome, Auth, AuthEmail, Forgot, Consent, Who, HealthConsent, ResetPassword, InviteAccept } from './entrada/Inicio';
import { NewProfile, Anamnese, Install, InstallApp, PermNotif, Generating, PlanReady } from './entrada/Configurar';
import ContaCover, { Perfil, Family, Invite, EditProfile, Appearance, Notifications, Units, DataExport, Help, Legal, LegalCover, About, Account, DeleteAccount } from './conta/Conta';
import PaywallCover from './conta/Paywall';

// Telas empilháveis
export const SCREENS = {
  // entrada
  splash: Splash, welcome: Welcome, auth: Auth, 'auth-email': AuthEmail, forgot: Forgot, consent: Consent, who: Who,
  'health-consent': HealthConsent, 'reset-password': ResetPassword, 'invite-accept': InviteAccept,
  'new-profile': NewProfile, anamnese: Anamnese, install: Install, 'perm-notif': PermNotif, generating: Generating, 'plan-ready': PlanReady,
  // abas
  hoje: Hoje, treinos: Treinos, alimentacao: Alimentacao, progresso: Progresso,
  // treino
  workout: Workout, 'workout-review': WorkoutReview, library: Library, exercise: Exercise, 'edit-workout': EditWorkout, 'edit-plan': EditPlan,
  // alimentação
  'meal-add': MealAdd, 'meal-photo': MealPhoto, 'meal-week': MealWeek, 'diet-interview': DietInterview, 'meal-plan': MealPlan, shopping: Shopping,
  // progresso
  history: History, session: Session, records: Records, measurements: Measurements, 'measure-add': MeasureAdd,
  // conta
  perfil: Perfil, family: Family, invite: Invite, 'edit-profile': EditProfile, 'add-profile': NewProfile,
  appearance: Appearance, notifications: Notifications, units: Units, 'install-app': InstallApp,
  'data-export': DataExport, help: Help, legal: Legal, about: About, account: Account, 'delete-account': DeleteAccount,
};

// Telas cheias que sobem de baixo
export const COVERS = {
  exec: ExecCover, finish: FinishCover, conta: ContaCover, paywall: PaywallCover, 'legal-doc': LegalCover,
};

// Sheets arrastáveis
export const SHEETS = {
  rest: RestSheet, swap: SwapSheet, coach: CoachSheet, pain: PainSheet, 'set-edit': SetEditSheet, food: FoodSheet, 'meal-swap': MealSwapSheet,
};
