# Cuestionarios

Aplicación web para practicar exámenes tipo test a partir de un PDF de preguntas (formato ExamTopics y similares).

- Sube un PDF → extrae preguntas, opciones, respuesta sugerida / más votada y una explicación de la comunidad.
- Preguntas **y opciones** en orden aleatorio en cada intento.
- Corrección inmediata, nota final y aprobado según el porcentaje que elijas.
- Repetir solo las falladas, historial de intentos, progreso guardado.
- Todo se procesa y guarda en el navegador (IndexedDB). Instalable como app (PWA).

## Desarrollo

```bash
npm install
npm run dev        # http://localhost:5173
npm run build
```

Probar el lector de PDF desde la terminal:

```bash
npx tsx scripts/dump-text.ts examen.pdf texto.txt
npx tsx scripts/test-parser.ts texto.txt 1 2 3
```

El código del lector está en `src/lib/parser.ts`. Cada push a `main` se publica en GitHub Pages.
