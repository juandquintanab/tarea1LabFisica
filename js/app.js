/* Calculadora estadística ±3σ
   - HTML/CSS/JS puros
   - Sin frameworks ni lógica inline
   - Listo para GitHub Pages
*/

(function(){
  // ---------- Utilidades de DOM ----------
  const $ = (sel, ctx = document) => ctx.querySelector(sel);
  const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));

  const inputsGrid = $('#inputsGrid');
  const addFieldBtn = $('#addFieldBtn');
  const removeFieldBtn = $('#removeFieldBtn');
  const exampleBtn = $('#exampleBtn');
  const calcBtn = $('#calcBtn');
  const clearBtn = $('#clearBtn');
  const messageArea = $('#messageArea');

  // Salidas
  const stepMean    = $('#step-mean');
  const stepSigma   = $('#step-sigma');
  const stepLimits  = $('#step-limits');
  const stepVar     = $('#step-var');
  const stepError   = $('#step-error');

  const meanValue   = $('#meanValue');
  const sigmaValue  = $('#sigmaValue');
  const lowerLimit  = $('#lowerLimit');
  const upperLimit  = $('#upperLimit');
  const varValue    = $('#varValue');
  const errorValue  = $('#errorValue');

  const MIN_FIELDS = 10;

  // ---------- Inicialización ----------
  createInitialFields(MIN_FIELDS);

  // Eventos de botones
  addFieldBtn.addEventListener('click', () => addField());
  removeFieldBtn.addEventListener('click', () => removeField());
  exampleBtn.addEventListener('click', () => fillExampleData());
  clearBtn.addEventListener('click', () => {
    clearAll();
    renderAlert('Se limpiaron los campos y se ocultaron los resultados.', 'info');
  });
  calcBtn.addEventListener('click', () => runPipeline());

  // ---------- Generación de campos ----------
  function createInitialFields(count = MIN_FIELDS){
    inputsGrid.innerHTML = '';
    for(let i = 0; i < count; i++){
      inputsGrid.appendChild(createField(i+1));
    }
  }

  function createField(index){
    const wrap = document.createElement('div');
    wrap.className = 'field';

    const id = `input-${uniqueId()}`;
    const label = document.createElement('label');
    label.setAttribute('for', id);
    label.textContent = `Valor ${index}`;

    const input = document.createElement('input');
    input.className = 'input';
    // Tipo texto para permitir libremente coma, punto y signo
    input.type = 'text';
    input.inputMode = 'decimal'; // pista para teclados móviles
    input.id = id;
    input.placeholder = 'Ej: 12,5 o -0.75';

    wrap.appendChild(label);
    wrap.appendChild(input);
    return wrap;
  }

  function addField(){
    const count = $$('.field', inputsGrid).length;
    const node = createField(count + 1);
    inputsGrid.appendChild(node);
    const input = $('input', node);
    input.focus();
  }

  function removeField(){
    const fields = $$('.field', inputsGrid);
    if(fields.length <= MIN_FIELDS){
      renderAlert(`Debe haber al menos ${MIN_FIELDS} campos.`, 'warn');
      return;
    }
    fields[fields.length - 1].remove();
    // Actualiza etiquetas
    $$('.field label', inputsGrid).forEach((lab, i) => lab.textContent = `Valor ${i+1}`);
  }

  // ---------- Normalización / Validación ----------
  // Devuelve number | null (si está vacío o token incompleto) | NaN si inválido
  function normalizeAndParseValue(str){
    if (typeof str !== 'string') return null;
    let s = str.trim();
    if (!s) return null;

    // Normalizaciones: coma→punto, menos unicode → ASCII, NBSP → espacio
    s = s.replace(/,/g, '.')
         .replace(/\u2212/g, '-')   // signo menos unicode (−) → "-"
         .replace(/\u00A0/g, ' ');  // NBSP → espacio normal

    // Ignorar tokens incompletos
    if (s === '-' || s === '.' || s === '-.' ) return null;

    // Permitir ".5" → "0.5" y "-.5" → "-0.5"
    if (/^\./.test(s)) s = '0' + s;
    if (/^-\./.test(s)) s = s.replace(/^-./, '-0.');

    const num = Number(s);
    if (!Number.isFinite(num)) return NaN;
    return num;
  }

  // Verifica si el texto representa un número válido después de normalizar
  function isValidNumericText(str){
    if (typeof str !== 'string') return false;
    const t = str.trim();
    if (!t) return true; // vacío se ignora, no es error
    const s = t.replace(/,/g, '.')
               .replace(/\u2212/g, '-')
               .replace(/\u00A0/g, ' ');
    if (s === '-' || s === '.' || s === '-.') return false;
    // opcional signo, dígitos con opcional punto, o ".5"-like
    return /^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(s);
  }

  // Lee inputs y devuelve: valores válidos, índices inválidos y conteos detallados
  function getValuesAndInvalids(){
    const values = [];
    const invalidIdx = [];
    const inputs = $$('.input', inputsGrid);

    const totalFields = inputs.length;
    let nonEmptyCount = 0;

    inputs.forEach((inp, i) => {
      const raw = inp.value;
      if (!raw.trim()){
        return; // vacío: ignorar
      }
      nonEmptyCount++;

      if (!isValidNumericText(raw)){
        invalidIdx.push(i + 1);
        return;
      }
      const parsed = normalizeAndParseValue(raw);
      if (Number.isNaN(parsed)){
        invalidIdx.push(i + 1);
        return;
      }
      if (parsed !== null){
        values.push(parsed);
      }
    });

    return { values, invalidIdx, totalFields, nonEmptyCount };
  }

  // ---------- Cálculos (MUESTRALES cuando corresponde) ----------
  function mean(arr){
    if (!arr.length) return NaN;
    const sum = arr.reduce((a,b)=>a+b,0);
    return sum / arr.length;
  }

  // Varianza muestral (divisor N-1)
  function varianceSample(arr){
    if (arr.length < 2) return NaN;
    const mu = mean(arr);
    const sq = arr.reduce((acc, x) => acc + Math.pow(x - mu, 2), 0);
    return sq / (arr.length - 1);
  }

  // Desviación muestral
  function stdDevSample(arr){
    const v = varianceSample(arr);
    return Math.sqrt(v);
  }

  function threeSigmaLimits(mu, s){
    return { lower: mu - 3*s, upper: mu + 3*s };
  }

  function filterByRange(arr, lower, upper){
    return arr.filter(x => x >= lower && x <= upper);
  }

  // ---------- Formato ----------
  const nf = new Intl.NumberFormat('es-ES', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 6
  });

  function formatNumber(x){
    if (typeof x !== 'number' || !Number.isFinite(x)) return '—';
    const rounded = Math.round((x + Number.EPSILON) * 1e6) / 1e6;
    return nf.format(rounded);
  }

  // ---------- Render / Mensajes ----------
  function hideAllSteps(){
    [stepMean, stepSigma, stepLimits, stepVar, stepError].forEach(step => {
      step.classList.remove('visible');
      step.setAttribute('aria-hidden', 'true');
    });
    meanValue.textContent  = '—';
    sigmaValue.textContent = '—';
    lowerLimit.textContent = '—';
    upperLimit.textContent = '—';
    varValue.textContent   = '—';
    errorValue.textContent = '—';
  }

  function revealStep(stepEl){
    stepEl.classList.add('visible');
    stepEl.setAttribute('aria-hidden', 'false');
  }

  function renderAlert(msg, type='info'){
    messageArea.innerHTML = '';
    const div = document.createElement('div');
    div.className = `alert ${type}`;
    div.textContent = msg;
    messageArea.appendChild(div);
  }

  // ---------- Pipeline ----------
  function runPipeline(){
    messageArea.innerHTML = '';
    hideAllSteps();

    const { values: allValues, invalidIdx, totalFields, nonEmptyCount } = getValuesAndInvalids();

    if (invalidIdx.length){
      renderAlert(
        `Error: Los campos ${invalidIdx.join(', ')} contienen valores no numéricos. ` +
        `Usa solo números (pueden ser negativos y decimales con punto o coma). ` +
        `Borra o corrige esos campos e intenta de nuevo.`,
        'error'
      );
      return;
    }

    if (allValues.length < MIN_FIELDS){
      renderAlert(`Se requieren al menos ${MIN_FIELDS} números válidos. Encontrados: ${allValues.length}.`, 'error');
      return;
    }

    // Paso 1: media (con todos los datos)
    const muAll = mean(allValues);
    if (!Number.isFinite(muAll)){
      renderAlert('No fue posible calcular la media con los datos proporcionados.', 'error');
      return;
    }
    meanValue.textContent = formatNumber(muAll);
    revealStep(stepMean);

    // Paso 2: desviación muestral (con todos los datos)
    const sAll = stdDevSample(allValues);
    if (!Number.isFinite(sAll)){
      renderAlert('No fue posible calcular la desviación estándar.', 'error');
      return;
    }
    sigmaValue.textContent = formatNumber(sAll);
    revealStep(stepSigma);

    // Paso 3: límites ±3s (usando μ y s de TODOS los datos)
    const { lower, upper } = threeSigmaLimits(muAll, sAll);
    lowerLimit.textContent = formatNumber(lower);
    upperLimit.textContent = formatNumber(upper);
    revealStep(stepLimits);

    // Filtrar por rango inclusivo
    const filtered = filterByRange(allValues, lower, upper);

    // Paso 4: varianza muestral (sobre la lista filtrada)
    if (filtered.length < 2){
      renderAlert(`Después del filtrado ±3σ quedaron ${filtered.length} valor(es). Se requieren al menos 2 para varianza y error.`, 'warn');
      return;
    }
    const varSampleFiltered = varianceSample(filtered);
    varValue.textContent = formatNumber(varSampleFiltered);
    revealStep(stepVar);

    // Paso 5: error = 3 × desviación muestral (filtrada)
    const sFiltered = Math.sqrt(varSampleFiltered);
    const errorAbs = 3 * sFiltered;
    errorValue.textContent = formatNumber(errorAbs);
    revealStep(stepError);

    renderAlert(
      `Cálculo completado. Campos totales: ${totalFields}. ` +
      `Con contenido: ${nonEmptyCount}. ` +
      `Válidos usados: ${allValues.length}. ` +
      `Tras filtrado: ${filtered.length}.`,
      'success'
    );
  }

  // ---------- Ejemplo y limpieza ----------
  function fillExampleData(){
    const sample = [12, 12.5, 13, 11.7, 12.2, 14.1, 12.9, 12.8, 11.9, 13.4, 12.6, 100, -25, 12.3, 13.1, 12.0, 11.8];
    const inputs = $$('.input', inputsGrid);
    const n = inputs.length;

    for (let i = 0; i < n; i++){
      const val = sample[i % sample.length];
      inputs[i].value = String(val); // se muestra con punto; el usuario puede usar coma al escribir
    }

    hideAllSteps();
    messageArea.innerHTML = '';
    renderAlert(`Ejemplo cargado con ${n} valores.`, 'info');
  }

  function clearAll(){
    $$('.input', inputsGrid).forEach(inp => { inp.value = ''; });
    hideAllSteps();
    messageArea.innerHTML = '';
  }

  // ---------- Helpers ----------
  function uniqueId(){
    return Math.random().toString(36).slice(2, 9);
  }
})();
