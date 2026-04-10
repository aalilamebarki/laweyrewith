import jwt from "jsonwebtoken";

const JWT_SECRET = process.env.JWT_SECRET || "";
if (!JWT_SECRET) {
  console.error("[jwtUtils] JWT_SECRET non défini — la vérification des tokens échouera !");
}

const JWT_EXPIRY = "7d";

export interface JwtPayload {
  userId: string;
  email: string;
}

export function signToken(payload: JwtPayload): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: JWT_EXPIRY });
}

export function verifyToken(token: string): JwtPayload | null {
  if (!JWT_SECRET) return null;
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as any;
    if (!decoded?.userId || !decoded?.email) return null;
    return { userId: decoded.userId, email: decoded.email };
  } catch {
    return null;
  }
}
