# TypeORM вместо Drizzle

Как заменить Drizzle на **TypeORM 1.1** в проекте из `fastify-starter`. Проверено запуском 26.12.2026: разработка, миграции, production.

1. [Когда делать замену](#когда-делать-замену)
2. [Чем отличается от Drizzle](#чем-отличается-от-drizzle)
3. [Шаги замены](#шаги-замены)
4. [Первая таблица и первый маршрут](#первая-таблица-и-первый-маршрут)
5. [Миграции каждый день](#миграции-каждый-день)
6. [Связи и транзакции](#связи-и-транзакции)
7. [Production](#production)
8. [Если что-то не работает](#если-что-то-не-работает)

## Когда делать замену

**В новом проекте, до первого `make setup`:** скопируйте заготовку (шаг 1 в [SETUP.md](SETUP.md)), выполните шаги отсюда и только потом настраивайте `.env` и запускайте. Если таблицы уже созданы через Drizzle, это не замена, а перенос данных — здесь он не описан.

Всё, что зависит от базы, в заготовке собрано в `src/database/`. Поэтому `src/app.ts`, очередь, проверка состояния и тесты не меняются.

## Чем отличается от Drizzle

| | Drizzle (в заготовке) | Prisma | TypeORM |
|---|---|---|---|
| Где описаны таблицы | `schema.ts`, TypeScript | `schema.prisma`, свой язык | классы с декораторами |
| Похоже в Laravel на | Query Builder | Eloquent по удобству, но без моделей-классов | Eloquent, вариант с классами |
| Запрос | `db.select().from(users)` | `db.user.findMany()` | `db.getRepository(User).find()` |
| Откат миграции | нет | нет | есть, `make rollback` |
| Отдельная генерация кода | нет | да, `prisma generate` | нет |

## Шаги замены

### Шаг 1. Пакеты

Нужен Node.js 24 на компьютере. Если его нет, выполните те же команды в контейнере:

```bash
docker run --rm -it -v "$PWD":/app -w /app node:24.24.0-trixie-slim bash
```

```bash
npm uninstall drizzle-orm drizzle-kit @types/pg
npm install typeorm
```

`pg` остаётся: через него TypeORM работает с PostgreSQL.

### Шаг 2. Удалите файлы Drizzle

```bash
rm -r drizzle drizzle.config.ts scripts src/database/schema.ts
```

### Шаг 3. Декораторы в tsconfig.json

В `tsconfig.json` добавьте в `compilerOptions` две строки:

```json
    "experimentalDecorators": true,
    "useDefineForClassFields": false,
```

и уберите `"drizzle.config.ts"` из строки `include`. В `eslint.config.js` уберите `'drizzle/'` из строки `ignores`.

- Первая строка включает декораторы `@Entity`, `@Column`.
- Вторая не даёт новому объекту заранее заполнить все поля значением `undefined`.

### Шаг 4. Подключение к базе

Создайте файл `src/database/database.options.ts`:

```ts
import type { DataSourceOptions } from 'typeorm';
import type { Env } from '../config/env.js';

/** Подключение к базе: одно и то же для приложения и для команд миграций. */
export function databaseOptions(env: Env) {
  return {
    type: 'postgres',
    host: env.DB_HOST,
    port: env.DB_PORT,
    database: env.DB_DATABASE,
    username: env.DB_USERNAME,
    password: env.DB_PASSWORD,
    // Сюда добавляйте все entity
    entities: [],
    // Схему меняют только миграции
    synchronize: false,
  } satisfies DataSourceOptions;
}
```

Создайте файл `src/database/data-source.ts`:

```ts
import { join } from 'node:path';
import { DataSource } from 'typeorm';
import { loadEnv } from '../config/env.js';
import { databaseOptions } from './database.options.js';

/** Только для команд миграций. Само приложение этот файл не использует. */
export default new DataSource({
  ...databaseOptions(loadEnv()),
  // В разработке миграции — файлы .ts, в production — скомпилированные .js
  migrations: [join(import.meta.dirname, 'migrations/*.{ts,js}')],
});
```

Замените целиком файл `src/database/database.ts`:

```ts
import { DataSource } from 'typeorm';
import type { Env } from '../config/env.js';
import { logger } from '../logger.js';
import { databaseOptions } from './database.options.js';

// Всё, что зависит от TypeORM, собрано здесь: остальной код вызывает эти функции

/** Подключается к базе. Если она не отвечает, приложение не запустится. */
export function createDatabase(env: Env) {
  return new DataSource({
    ...databaseOptions(env),
    // Без этого обработчика обрыв связи с базой завершил бы процесс
    poolErrorHandler: (error: unknown) => logger.error(error, 'Ошибка PostgreSQL'),
  }).initialize();
}

export type Database = DataSource;

/** Проверка связи для /health/ready. */
export async function pingDatabase(db: Database) {
  await db.query('SELECT 1');
}

/** Закрыть соединения при остановке. */
export async function closeDatabase(db: Database) {
  await db.destroy();
}
```

TypeORM подключается сразу, а не при первом запросе. Поэтому и в `src/main.ts`, и в `src/worker.ts` добавьте `await`:

```ts
const db = await createDatabase(env);
```

### Шаг 5. Docker

В `docker/node.Dockerfile` удалите три строки в конце: комментарий «Миграции: SQL-файлы и скрипт…» и две команды `COPY` под ним. Миграции TypeORM — обычный код и попадают в `dist/`.

В `docker-compose.prod.yml` в сервисе `fastify-migrate` замените строку `command` на:

```yaml
    command: [ "node", "node_modules/typeorm/cli.js", "migration:run", "-d", "dist/database/data-source.js" ]
```

`docker-compose.yml` не меняется.

### Шаг 6. Makefile

> В `Makefile` отступы — это символы Tab, а не пробелы. Если после вставки `make` пишет `missing separator`, проверьте отступы.

1. В начале замените комментарий и строку `DRIZZLE = ...` на:

```makefile
# Команды TypeORM внутри контейнера приложения
TYPEORM = $(COMPOSE) exec $(APP_SERVICE) npx tsx node_modules/typeorm/cli.js
DATA_SOURCE = -d src/database/data-source.ts
```

2. В `.PHONY` замените `migration-create migration-drop fresh` на `migration-create rollback fresh`.

3. В `check-files` замените строку с `drizzle.config.ts` на:

```makefile
	@test -f src/database/data-source.ts || (printf "$(RED)✗ src/database/data-source.ts не найден$(NC)\n" && exit 1)
```

4. Весь раздел от `# --- Миграции ---` до `# --- Тесты ---` замените на:

```makefile
# --- Миграции ---

migrate: ## Запустить миграции
	$(TYPEORM) migration:run $(DATA_SOURCE)

migrate-status: ## Показать, какие миграции выполнены
	@$(TYPEORM) migration:show $(DATA_SOURCE)

migration-generate: ## Создать миграцию по изменениям в entity (make migration-generate NAME=AddUsers)
	@test -n "$(NAME)" || (printf "$(RED)✗ Укажите имя: make migration-generate NAME=AddUsers$(NC)\n" && exit 1)
	$(TYPEORM) migration:generate --pretty $(DATA_SOURCE) src/database/migrations/$(NAME)

migration-create: ## Создать пустую миграцию (make migration-create NAME=FillRoles)
	@test -n "$(NAME)" || (printf "$(RED)✗ Укажите имя: make migration-create NAME=FillRoles$(NC)\n" && exit 1)
	$(TYPEORM) migration:create src/database/migrations/$(NAME)

rollback: ## Откатить последнюю миграцию
	$(TYPEORM) migration:revert $(DATA_SOURCE)

fresh: ## Удалить все таблицы и выполнить миграции заново
	$(TYPEORM) schema:drop $(DATA_SOURCE)
	@$(MAKE) migrate

```

### Шаг 7. Запуск

```bash
cp .env.example .env
make setup
make validate
```

## Первая таблица и первый маршрут

1. Создайте файл `src/users/user.entity.ts`:

```ts
import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('users')
export class User {
  @PrimaryGeneratedColumn('identity')
  id!: number;

  @Column('text', { unique: true })
  email!: string;
}
```

**Тип колонки всегда пишите явно:** `@Column('text')`, `@Column('int')`, `@Column('timestamptz')`. В примерах из интернета и из NestJS часто стоит просто `@Column()`, и TypeORM узнаёт тип из TypeScript. Здесь это не сработает: `tsx`, который запускает код в разработке, такие сведения о типах не передаёт.

2. Подключите entity в `src/database/database.options.ts`:

```ts
    entities: [User],
```

и импорт в начале файла:

```ts
import { User } from '../users/user.entity.js';
```

3. Создайте миграцию, прочитайте её в `src/database/migrations/` и выполните:

```bash
make migration-generate NAME=AddUsers
make migrate
```

4. Создайте файл `src/users/users.routes.ts`:

```ts
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { AppDeps } from '../app.js';
import { QueryFailedError } from 'typeorm';
import { User } from './user.entity.js';

const createUser = z.object({ email: z.email() });

export const usersRoutes: FastifyPluginAsyncZod<AppDeps> = async (app, { db, queue }) => {
  app.get('/', () => db.getRepository(User).find());

  app.post('/', { schema: { body: createUser } }, async (request, reply) => {
    const data = request.body;
    const users = db.getRepository(User);
    try {
      const user = await users.save(users.create(data));
      await queue.add('welcome-email', { userId: user.id });
      return reply.code(201).send(user);
    } catch (error) {
      if (error instanceof QueryFailedError && error.driverError.code === '23505') {
        return reply.code(409).send({ message: 'Такой email уже есть' });
      }
      throw error;
    }
  });
};
```

Вызывайте `db.getRepository(User)` внутри обработчика, а не сразу в `usersRoutes`: тесты подключают маршруты без настоящей базы.

`23505` — код самой PostgreSQL для нарушения уникальности. `23503` — нарушена связь между таблицами.

5. Подключите маршруты в `src/app.ts` рядом с `/health`:

```ts
await app.register(usersRoutes, { prefix: '/users', ...deps });
```

и импорт в начале файла:

```ts
import { usersRoutes } from './users/users.routes.js';
```

6. Проверьте:

```bash
curl -H 'Content-Type: application/json' -d '{"email":"anna@example.com"}' http://localhost:3000/users
curl http://localhost:3000/users
```

Задача `welcome-email` попадёт в очередь, но обработчика для неё ещё нет: в `make logs-worker` будет ошибка, пока вы его не добавите. Как это сделать — в разделе «Очередь и расписание» в [SETUP.md](SETUP.md).

| Eloquent | TypeORM, `users = db.getRepository(User)` |
|---|---|
| `User::all()` | `users.find()` |
| `User::find($id)` | `users.findOneBy({ id })` |
| `User::findOrFail($id)` | `users.findOneByOrFail({ id })` |
| `User::where('email', $x)->first()` | `users.findOneBy({ email: x })` |
| `User::create([...])` | `users.save(users.create({ ... }))` |
| `$user->update([...])` | `users.update({ id }, { ... })` |
| `$user->delete()` | `users.delete({ id })` |
| `->orderBy('id')->skip(20)->take(10)` | `users.find({ order: { id: 'ASC' }, skip: 20, take: 10 })` |

## Миграции каждый день

1. Измените entity. Новую добавьте в `entities` в `database.options.ts`: иначе TypeORM её не увидит.
2. `make migration-generate NAME=...` — TypeORM сравнит entity с базой. Поэтому сначала должны быть выполнены все прошлые миграции.
3. Прочитайте файл. **Переименование колонки** TypeORM часто оформляет как удаление и создание новой, и данные в ней пропадут. Замените эти строки на `ALTER TABLE ... RENAME COLUMN ... TO ...` и в `up`, и в `down`.
4. `make migrate`.

| Laravel | Здесь |
|---|---|
| `php artisan make:migration` | `make migration-create NAME=...` |
| — | `make migration-generate NAME=...` |
| `php artisan migrate` | `make migrate` |
| `php artisan migrate:status` | `make migrate-status` |
| `php artisan migrate:rollback` | `make rollback` (откатывает одну миграцию) |
| `php artisan migrate:fresh` | `make fresh` |

**Не включайте `synchronize: true`:** TypeORM начнёт менять таблицы сам при каждом запуске и на рабочей базе может удалить данные.

## Связи и транзакции

Один пользователь — много статей. Создайте файл `src/posts/post.entity.ts`:

```ts
import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { User } from '../users/user.entity.js';

@Entity('posts')
export class Post {
  @PrimaryGeneratedColumn('identity')
  id!: number;

  @Column('text')
  title!: string;

  @Index()
  @Column('int', { name: 'user_id' })
  userId!: number;

  @ManyToOne(() => User, (user) => user.posts, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: User;
}
```

Замените целиком файл `src/users/user.entity.ts`:

```ts
import { Column, Entity, OneToMany, PrimaryGeneratedColumn } from 'typeorm';
import { Post } from '../posts/post.entity.js';

@Entity('users')
export class User {
  @PrimaryGeneratedColumn('identity')
  id!: number;

  @Column('text', { unique: true })
  email!: string;

  @OneToMany(() => Post, (post) => post.user)
  posts!: Post[];
}
```

Добавьте `Post` в `entities` и создайте миграцию. В таблице появится только `user_id`; поля `posts` и `user` нужны для запросов.

```ts
// Как User::with('posts')->get(): без проблемы N+1
const users = await db.getRepository(User).find({ relations: { posts: true } });

// Как DB::transaction(): либо сохранится всё, либо ничего
await db.transaction(async (tx) => {
  const user = await tx.save(User, { email: 'ivan@example.com' });
  await tx.save(Post, { title: 'Привет', userId: user.id });
});
```

Внутри транзакции пишите `tx`, а не `db`: запрос через `db` выполнится отдельно и не отменится.

## Production

```bash
cp .env.production.example .env.production
make up-prod
```

Миграции выполняет контейнер `fastify-migrate`, приложение ждёт его. В Dokploy всё как в [SETUP.md](SETUP.md). Если миграция упала, её изменения отменяются целиком: исправьте файл и повторите деплой.

## Если что-то не работает

- **`ColumnTypeUndefinedError`** — у `@Column()` не указан тип: напишите `@Column('text')`.
- **`No metadata for "User" was found`** — entity не добавлена в `entities` в `database.options.ts`.
- **`No changes in database schema were found`** — то же самое, или entity не менялась.
- **`Cannot access 'User' before initialization`** — два файла entity импортируют друг друга, и тип поля вычислен слишком рано. В связях пишите стрелочную функцию: `() => User`, а не `User`.
- **`relation "users" does not exist`** — миграции не выполнены: `make migrate`.
