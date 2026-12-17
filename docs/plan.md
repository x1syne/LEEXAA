# Lyokha Jump Foundation Implementation Plan

> **For agentic workers:** использовать executing-plans для последовательных этапов, независимые расчёты и backend допускают параллельную работу. Каждый этап меняет не более трёх файлов.

**Goal:** проверяемая основа mini app и админки в выбранном дизайне.

**Architecture:** один TypeScript-проект с отдельными client, server и domain. PostgreSQL/Storage через сервер. Временно доступен явно обозначенный локальный demo.

**Tech Stack:** React, Vite, Fastify, PostgreSQL, Supabase Storage, Vitest, pnpm.

**Spec:** docs/design.md

## Global Constraints

- pnpm minimumReleaseAge: 2880, точные версии и lockfile
- Секреты только на сервере, не VITE_ и не в Git
- Нет push/amend без явной команды пользователя
- Нет изменений существующих проектов Supabase
- Любое изменение — отдельная задача максимум на три файла
- Неподключённые сервисы явно обозначены

## Review Focus

- Чужой user ID в параметрах запроса не расширяет доступ
- Изменение профиля не переписывает результат старой попытки
- Изменение упражнения не изменяет опубликованную версию
- Невалидный локальный ввод не создаёт NaN/Infinity
- Demo не даёт доступ к реальным данным и admin API

## Этапы

1. [ ] Конфигурация: package.json, pnpm-workspace.yaml, .gitignore. Проверка pnpm install и minimumReleaseAge
2. [ ] Сборка: tsconfig.json, vite.config.ts, index.html. Проверка TypeScript/Vite после client
3. [ ] Контракты: src/shared/contracts.ts. Общие форматы профиль/попытка/упражнение/тренировка
4. [ ] Расчёты: src/domain/metrics.test.ts → src/domain/metrics.ts. RED→GREEN; 312−240=72; t=.65→51.79137 см; 308→312 при цели320=1/3; чужие методы не смешивать
5. [ ] Авторизация: src/server/auth.test.ts → src/server/auth.ts. RED→GREEN подмена подписи, истёкший initData, попытка получить admin
6. [ ] Схема: supabase/schema.sql, src/server/store.ts. Ограничения, ownership, версии; проверка PostgreSQL после создания проекта
7. [ ] API: src/server/app.test.ts → src/server/app.ts, src/server/index.ts. RED→GREEN 401/403, profile/attempt/workout/admin/media
8. [ ] Тема и запуск client: src/client/theme.css, src/client/main.tsx, src/client/api.ts. Три исходных цвета, состояния подключения
9. [ ] Дневник: src/client/App.tsx, src/client/Athlete.tsx, src/client/Demo.ts. Сегодня/замер/прогресс/профиль, локальные данные явно demo
10. [ ] Программа и admin: src/client/Training.tsx, src/client/Admin.tsx, src/client/app.css. Упражнения, версия, замена видео, форма подходов
11. [ ] Передача: README.md, .env.example, docs/status.md. Инструкции, результаты проверок, недостающая конфигурация
12. [ ] Финальная проверка: pnpm test, pnpm typecheck, pnpm build, проверка браузером; независимое ревью и исправление существенных ошибок

Каждый логический модуль с расчётами/доступом сначала получает проверку, наблюдаем её отказ, затем реализацию. Для статической темы/обвязки достаточно сборки и визуальной проверки. Remote GitHub upload — после отдельной явной команды согласно AGENTS.md.
