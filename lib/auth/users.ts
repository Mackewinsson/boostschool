import { getSql } from "@/lib/db/client";
import type { StudentSummary } from "@/lib/materials/types";
import { hashPassword, MIN_PASSWORD_LENGTH } from "./password";
import type { UserRole } from "./constants";

export type AuthUser = {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  role: UserRole;
  active: boolean;
  clerkUserId: string | null;
};

/** Public user row for admin UI (no password hash). */
export type ManagedUser = {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  active: boolean;
  linkedStudentIds: string[];
  linkedStudentNames: string[];
};

type UserRow = {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  role: UserRole;
  active: boolean;
  clerk_user_id: string | null;
};

type ManagedUserRow = {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  active: boolean;
};

type ParentLinkRow = {
  parent_user_id: string;
  student_user_id: string;
  student_name: string;
};

type StudentRow = {
  id: string;
  email: string;
  name: string;
};

function mapUser(row: UserRow): AuthUser {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    passwordHash: row.password_hash,
    role: row.role,
    active: Boolean(row.active),
    clerkUserId: row.clerk_user_id,
  };
}

function mapManagedUser(
  row: ManagedUserRow,
  links?: { ids: string[]; names: string[] },
): ManagedUser {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    active: Boolean(row.active),
    linkedStudentIds: links?.ids ?? [],
    linkedStudentNames: links?.names ?? [],
  };
}

function groupParentLinks(
  rows: ParentLinkRow[],
): Map<string, { ids: string[]; names: string[] }> {
  const grouped = new Map<string, { ids: string[]; names: string[] }>();
  for (const row of rows) {
    const current = grouped.get(row.parent_user_id) ?? { ids: [], names: [] };
    current.ids.push(row.student_user_id);
    current.names.push(row.student_name);
    grouped.set(row.parent_user_id, current);
  }
  return grouped;
}

function splitName(name: string): { firstName: string | null; lastName: string | null } {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (parts.length === 0) {
    return { firstName: null, lastName: null };
  }

  return {
    firstName: parts[0] ?? null,
    lastName: parts.length > 1 ? parts.slice(1).join(" ") : null,
  };
}

export async function findUserByEmail(email: string): Promise<AuthUser | null> {
  const sql = getSql();
  const rows = (await sql`
    SELECT id, email, name, password_hash, role, active, clerk_user_id
    FROM users
    WHERE email = ${email.toLowerCase()}
    LIMIT 1
  `) as UserRow[];

  return rows[0] ? mapUser(rows[0]) : null;
}

export async function findUserById(id: string): Promise<AuthUser | null> {
  const sql = getSql();
  const rows = (await sql`
    SELECT id, email, name, password_hash, role, active, clerk_user_id
    FROM users
    WHERE id = ${id}::uuid
    LIMIT 1
  `) as UserRow[];

  return rows[0] ? mapUser(rows[0]) : null;
}

export async function listUsers(): Promise<ManagedUser[]> {
  const sql = getSql();
  const [userRows, linkRows] = await Promise.all([
    sql`
      SELECT u.id, u.email, u.name, u.role, u.active
      FROM users u
      ORDER BY u.email ASC
    `,
    sql`
      SELECT ps.parent_user_id, ps.student_user_id, u.name AS student_name
      FROM parent_students ps
      INNER JOIN users u ON u.id = ps.student_user_id
      ORDER BY u.name ASC, u.email ASC
    `,
  ]);
  const rows = userRows as ManagedUserRow[];
  const links = linkRows as ParentLinkRow[];

  const grouped = groupParentLinks(links);
  return rows.map((row) => mapManagedUser(row, grouped.get(row.id)));
}

export async function getManagedUserById(id: string): Promise<ManagedUser | null> {
  const sql = getSql();
  const [userRows, linkRows] = await Promise.all([
    sql`
      SELECT u.id, u.email, u.name, u.role, u.active
      FROM users u
      WHERE u.id = ${id}::uuid
      LIMIT 1
    `,
    sql`
      SELECT ps.parent_user_id, ps.student_user_id, u.name AS student_name
      FROM parent_students ps
      INNER JOIN users u ON u.id = ps.student_user_id
      WHERE ps.parent_user_id = ${id}::uuid
      ORDER BY u.name ASC, u.email ASC
    `,
  ]);
  const rows = userRows as ManagedUserRow[];
  const links = linkRows as ParentLinkRow[];

  const row = rows[0];
  if (!row) {
    return null;
  }
  return mapManagedUser(row, groupParentLinks(links).get(row.id));
}

async function countActiveAdmins(): Promise<number> {
  const sql = getSql();
  const rows = (await sql`
    SELECT count(*)::int AS count
    FROM users
    WHERE role = 'admin' AND active = true
  `) as { count: number }[];
  return rows[0]?.count ?? 0;
}

export async function listStudents(): Promise<StudentSummary[]> {
  const sql = getSql();
  const rows = (await sql`
    SELECT id, email, name
    FROM users
    WHERE role = 'student' AND active = true
    ORDER BY email ASC
  `) as StudentRow[];

  return rows.map((row) => {
    const { firstName, lastName } = splitName(row.name);
    return {
      id: row.id,
      email: row.email,
      name: row.name,
      firstName,
      lastName,
    };
  });
}

export async function createUser(input: {
  email: string;
  name: string;
  password: string;
  role: UserRole;
  active?: boolean;
}) {
  const sql = getSql();
  const passwordHash = await hashPassword(input.password);
  const active = input.active ?? true;
  const rows = (await sql`
    INSERT INTO users (email, name, password_hash, role, active)
    VALUES (
      ${input.email.toLowerCase()},
      ${input.name},
      ${passwordHash},
      ${input.role},
      ${active}
    )
    RETURNING id, email, name, password_hash, role, active, clerk_user_id
  `) as UserRow[];

  return mapUser(rows[0]);
}

export async function updateUser(input: {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  active: boolean;
  password?: string;
  actorUserId: string;
}): Promise<ManagedUser> {
  const existing = await findUserById(input.id);
  if (!existing) {
    throw new Error("USER_NOT_FOUND");
  }

  if (input.id === input.actorUserId && !input.active) {
    throw new Error("CANNOT_DEACTIVATE_SELF");
  }

  if (input.id === input.actorUserId && input.role !== "admin") {
    throw new Error("CANNOT_DEMOTE_SELF");
  }

  if (existing.role === "admin" && existing.active) {
    const demotingOrDeactivating = input.role !== "admin" || !input.active;
    if (demotingOrDeactivating) {
      const admins = await countActiveAdmins();
      if (admins <= 1) {
        throw new Error("LAST_ADMIN");
      }
    }
  }

  const sql = getSql();
  const email = input.email.trim().toLowerCase();

  if (input.password && input.password.length >= MIN_PASSWORD_LENGTH) {
    const passwordHash = await hashPassword(input.password);
    await sql`
      UPDATE users
      SET
        name = ${input.name.trim()},
        email = ${email},
        role = ${input.role},
        active = ${input.active},
        password_hash = ${passwordHash},
        updated_at = now()
      WHERE id = ${input.id}::uuid
    `;
  } else {
    await sql`
      UPDATE users
      SET
        name = ${input.name.trim()},
        email = ${email},
        role = ${input.role},
        active = ${input.active},
        updated_at = now()
      WHERE id = ${input.id}::uuid
    `;
  }

  const updated = await getManagedUserById(input.id);
  if (!updated) {
    throw new Error("USER_NOT_FOUND");
  }
  return updated;
}

export async function deactivateUser(
  userId: string,
  actorUserId: string,
): Promise<void> {
  if (userId === actorUserId) {
    throw new Error("CANNOT_DEACTIVATE_SELF");
  }
  const existing = await findUserById(userId);
  if (!existing) {
    throw new Error("USER_NOT_FOUND");
  }
  if (existing.role === "admin" && existing.active) {
    const admins = await countActiveAdmins();
    if (admins <= 1) {
      throw new Error("LAST_ADMIN");
    }
  }
  const sql = getSql();
  await sql`
    UPDATE users
    SET active = false, updated_at = now()
    WHERE id = ${userId}::uuid
  `;
}

export async function deleteUser(
  userId: string,
  actorUserId: string,
): Promise<void> {
  if (userId === actorUserId) {
    throw new Error("CANNOT_DELETE_SELF");
  }
  const existing = await findUserById(userId);
  if (!existing) {
    throw new Error("USER_NOT_FOUND");
  }
  if (existing.role === "admin" && existing.active) {
    const admins = await countActiveAdmins();
    if (admins <= 1) {
      throw new Error("LAST_ADMIN");
    }
  }
  const sql = getSql();
  await sql`
    DELETE FROM users
    WHERE id = ${userId}::uuid
  `;
}

export async function updateUserPassword(userId: string, password: string) {
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new Error("PASSWORD_TOO_SHORT");
  }

  const sql = getSql();
  const passwordHash = await hashPassword(password);
  const rows = (await sql`
    UPDATE users
    SET password_hash = ${passwordHash}, updated_at = now()
    WHERE id = ${userId}::uuid
    RETURNING id
  `) as { id: string }[];

  if (rows.length === 0) {
    throw new Error("USER_NOT_FOUND");
  }

  return true;
}
