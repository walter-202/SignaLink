# Avatar LSB de demostración

- `signalink_avatar.glb`: avatar exportado desde MakeHuman/MPFB con el clip `HOLA` (20,540,968 bytes).
- La fuente de Blender está en [`apps/web/assets/avatars/signalink_avatar_source.blend`](../../assets/avatars/signalink_avatar_source.blend) con la acción `HOLA`; se guarda fuera de `public` para evitar descargarla desde la aplicación.
- [`signalink_avatar_v5_refined.glb`](signalink_avatar_v5_refined.glb) · [Manifiesto V5.32](signalink_avatar_v5_refined.manifest.json), 43 articulaciones y 42 clips en 14 002 348 bytes. Incluye estudios técnicos y «Hola» provisional. Ver el [flujo de animación](../../../../docs/architecture/README.md).

Los assets base y la salida del avatar son CC0 según la licencia de MakeHuman/MPFB.
El código de MPFB (GPL) y MakeHuman (AGPL) no se redistribuye en este repositorio.

El clip `HOLA` es propio y **provisional**: se basa en la referencia del Módulo 1
de LSB (página 56), pero no ha sido validado por una persona competente en LSB.
Atención solicita el modelo bajo demanda. El visor de pruebas puede precargarlo. El GLB embebe sus texturas;
el `.blend` conserva referencias a texturas locales de MPFB y no es autónomo.

El manifiesto actual, la fuente y los informes de QA se conservan en
[`apps/web/assets/avatars/signalink-avatar-v5/`](../../assets/avatars/signalink-avatar-v5/).
La revisión y límites lingüísticos están en
[`docs/research/avatar-v5.md`](../../../../docs/research/avatar-v5.md).
