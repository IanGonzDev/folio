# Mi binder (alfa)

**Folio**: binder 3D de cartas de Magic para coleccionar. La página publicada es `folio.html` (el binder 3D); `index.html` + `app.js` es la versión anterior, que no se publica.

- **Cartas e imágenes:** Scryfall, consultado en vivo desde la app.
- **Precios:** lista pública de Card Kingdom (NM, normal y foil, con stock). GitHub Actions la baja todos los días, la parte en `prices/XX.json` (por los dos primeros caracteres del ID de Scryfall) y la publica con la app. La app lee solo el archivo de cada carta.
- **Tus cartas:** se guardan en el navegador de cada dispositivo. Para pasarlas de uno a otro: menú ⋯ → *Copiar respaldo* → en el otro, *Pegar respaldo*.

## Probar en tu PC

```powershell
node scripts/build-prices.mjs prices
node serve.mjs
```

Abrí http://127.0.0.1:4180

## Publicar (GitHub Pages)

1. Creá un repo vacío en GitHub (por ejemplo `binder`) y subí esta carpeta a `main`.
2. En el repo: Settings → Pages → Source: **GitHub Actions**.
3. El workflow **Publicar binder** arma la app con los precios del día. Corre en cada push y todos los días a las 10:17 UTC.
4. Abrí `https://<usuario>.github.io/binder/` en el celular → menú del navegador → *Agregar a pantalla de inicio* / *Instalar app*.

## Cómo se usa

- Pasá páginas con las flechas, el teclado (← →) o deslizando la hoja con el dedo o el mouse.
- Tocá un bolsillo vacío o *Agregar carta*, buscá por nombre y elegí la edición.
- Arrastrá una carta para cambiarla de bolsillo (en el celular: mantené apretado). Llevala al borde para pasar de página.
- Tocá una carta para ver la ficha, el precio de Card Kingdom, el stock y cambiar normal/foil.
