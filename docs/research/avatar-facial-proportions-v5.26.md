# V5.26 retirada: ajuste global de proporciones

Esta nota documenta un intento retirado en V5.27. La compresión global del
tercio inferior y la elevación de la línea del cabello modificaron demasiado la
silueta craneal. No representa el modelo activo. La decisión actual se describe
en [referencias y restitución del cráneo V5.27](avatar-facial-proportions-v5.27.md).

---

# Referencias de proporción facial para el avatar V5.26 (histórico)

## Qué se consultó

- [Análisis facial 3D de adultos jóvenes colombianos](https://doi.org/10.1055/s-0040-1712071): estudio con estereofotogrametría de 135 participantes de 19–32 años. En la tabla masculina, el ancho bizigomático medio es 143,08 mm, el ancho gonial 120,58 mm y el ancho nasal 35,60 mm. Sus razones son 0,843 para mandíbula/pómulos y 0,249 para nariz/pómulos. La muestra colombiana sirve como referencia latinoamericana cercana, no como norma boliviana ni como promedio de usuarios de LSB.
- [Facial modeling and measurement based upon homologous topographical features](https://doi.org/10.1371/journal.pone.0304561), PLOS ONE (2024): modela rasgos como regiones anatómicas que se mezclan entre sí. Describe por separado raíz, dorso, punta y alas nasales; la proyección maxilar forma una base amplia que continúa hacia la nariz, labios y mejillas. Esta guía desaconseja construir la nariz como una sola esfera o cono superpuesto.
- [Comparación antropométrica 3D entre adultos de Brasil y Perú](https://bds.ict.unesp.br/index.php/cob/article/view/1453): advierte que dimensiones y proyección nasal cambian entre poblaciones, aunque algunos índices proporcionales puedan ser parecidos. Refuerza que una muestra regional no debe imponerse como plantilla universal.

## Cambios aplicados

La anchura de la mandíbula a la altura del ángulo se redujo de 0,165 a 0,160 m, conservando 0,190 m en la zona cigomática. La razón de la geometría pasa de 0,868 a 0,842, cercana al 0,843 de la muestra colombiana. A la escala del avatar, los anchos correspondientes son aproximadamente 0,301 m y 0,357 m; son medidas del personaje, no dimensiones humanas.

La línea frontal del cabello subió 65 mm en el espacio fuente, exponiendo más frente. El tercio inferior se acortó con una compresión vertical suave de hasta 56 mm hacia el mentón; la derivada también transforma las normales y los desplazamientos de los morph targets. La transición empieza bajo la base nasal y se desvanece para mantener estable la nariz, el maxilar y el tercio medio. La proporción calculada de los tercios queda en 35,7/27,2/37,1 %, próxima al 35,4/27,5/37,1 % del estudio, sin imponerla como norma universal.

La nariz ahora distingue una depresión de raíz discreta, un dorso más estrecho, punta redondeada, alas, surco alar y columela. La proyección maxilar es un plano ancho y suave integrado en la piel, que sostiene la base nasal y el labio superior. La envolvente de parámetros de las alas nasales equivale a una razón de aproximadamente 0,247 respecto al ancho cigomático, próxima al 0,249 de la tabla masculina. Es una comprobación paramétrica; no reemplaza medir hitos anatómicos sobre escaneos comparables.

## Límites

El personaje es un avatar estilizado y la fuente antropométrica no es boliviana. Estos cocientes son guías de modelado, no una afirmación sobre la diversidad física del público. El cambio se comprueba con malla, render y deformación del rig; la armonía percibida aún requiere revisión artística con vistas frontal, tres cuartos y perfil. No se afirma una similitud porcentual con la imagen de referencia ni una validación por especialistas.
