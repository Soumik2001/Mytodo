import { Injectable, OnModuleDestroy } from '@nestjs/common';
import mysql, { type ResultSetHeader } from 'mysql2/promise';

@Injectable()
export class Db implements OnModuleDestroy {
  private readonly pool = mysql.createPool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    dateStrings: ['DATE'], // due dates stay 'YYYY-MM-DD', with no timezone shift
  });

  /** SELECT: returns the rows. Always pass values through `params`, never into the SQL string. */
  async query<T = Record<string, any>>(sql: string, params: unknown[] = []): Promise<T[]> {
    const [rows] = await this.pool.query(sql, params);
    return rows as T[];
  }

  /** INSERT, UPDATE or DELETE: returns insertId and affectedRows. */
  async run(sql: string, params: unknown[] = []): Promise<ResultSetHeader> {
    const [result] = await this.pool.query(sql, params);
    return result as ResultSetHeader;
  }

  onModuleDestroy() {
    return this.pool.end();
  }
}
