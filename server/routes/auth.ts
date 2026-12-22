import { Router, type Request, type Response } from 'express';
import {
  type AuthenticatedRequest,
  createEvalUser,
  loginUser,
  requireAuth,
  signupUser,
  updateUserProfile,
} from '../services/auth.js';
import { SUPPORTED_CITIES } from '../services/geo.js';
import { KNOWN_ALLERGENS } from '../services/guardrails.js';

export function createAuthRouter(): Router {
  const router = Router();

  router.post('/auth/signup', (req: Request, res: Response) => {
    try {
      const { email, password, name, diet, allergens, city, address, budget } = req.body ?? {};
      const result = signupUser({ email, password, name, diet, allergens, city, address, budget });
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Signup failed' });
    }
  });

  router.post('/auth/login', (req: Request, res: Response) => {
    try {
      const { email, password } = req.body ?? {};
      const result = loginUser(String(email ?? ''), String(password ?? ''));
      res.json(result);
    } catch (err) {
      res.status(401).json({ error: err instanceof Error ? err.message : 'Login failed' });
    }
  });

  router.get('/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({
      user: req.user,
      meta: { cities: SUPPORTED_CITIES, allergens: KNOWN_ALLERGENS },
    });
  });

  router.patch('/profile', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const updated = updateUserProfile(req.user!.id, req.body ?? {});
      res.json({ user: updated });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Profile update failed' });
    }
  });

  /**
   * Required contract: POST /api/eval/token
   * Creates a fresh user with the specified profile and returns { token, user }.
   */
  router.post('/eval/token', (req: Request, res: Response) => {
    try {
      const body = req.body ?? {};
      const { user, token } = createEvalUser({
        diet: body.diet,
        allergens: body.allergens,
        city: body.city,
        budget: body.budget,
        name: body.name,
        address: body.address,
        lat: body.lat,
        lng: body.lng,
      });
      res.status(201).json({ token, user });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create eval token' });
    }
  });

  return router;
}
