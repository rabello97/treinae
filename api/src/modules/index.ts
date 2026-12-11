import type { FastifyInstance } from 'fastify';
import { authRoutes } from './auth.js';
import { meRoutes } from './me.js';
import { profileRoutes } from './profiles.js';
import { catalogRoutes } from './catalog.js';
import { planRoutes } from './plans.js';
import { sessionRoutes } from './sessions.js';
import { progressRoutes } from './progress.js';
import { nutritionRoutes } from './nutrition.js';
import { coachRoutes } from './coach.js';
import { pushRoutes } from './push.js';
import { inviteRoutes } from './invites.js';
import { billingRoutes } from './billing.js';
import { syncRoutes } from './sync.js';
import { measurementRoutes } from './measurements.js';
import { mealPlanRoutes } from './mealplan.js';
import { householdRoutes } from './household.js';

export async function routes(app: FastifyInstance) {
  for (const r of [authRoutes, meRoutes, profileRoutes, catalogRoutes, planRoutes, sessionRoutes, progressRoutes, nutritionRoutes, coachRoutes, pushRoutes, inviteRoutes, billingRoutes, syncRoutes, measurementRoutes, mealPlanRoutes, householdRoutes]) {
    await app.register(r);
  }
}
