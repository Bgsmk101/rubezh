(() => {
  'use strict';
  const startup = window.rubezhStartup;
  const revision = 'a6eca7fd1acf';
  const manifestFile = 'assets/manifest.json';
  const modelsFile = 'assets/models.bin';
  const choose = document.getElementById('loadingChoose');
  const folder = document.getElementById('loadingFolder');
  const offline = location.protocol === 'file:';
  let loading = false;

  function entries(list, allowed) {
    return Object.entries(list).map(([name,path]) => {
      if (!/^[a-zA-Z0-9_-]+$/.test(name) || !allowed.test(path)) throw new Error('Некорректный путь ресурса.');
      return [name,path];
    });
  }

  async function start(readManifest, readBytes, getURL) {
    if (loading) return;
    loading = true;
    startup.waiting('Загрузка моделей');
    const localURLs = [];
    const url = path => {
      const address = getURL(path);
      if (offline) localURLs.push(address);
      return address;
    };
    let assets;
    try {
      const [manifest,geometry] = await Promise.all([readManifest(),readBytes(modelsFile)]);
      if (manifest.format!==1 || !manifest.models || !manifest.textures || !manifest.modelFiles ||
          !manifest.hangarPictures || manifest.bytes!==geometry.byteLength) {
        throw new Error('Файлы игры взяты из разных версий.');
      }
      const models = entries(manifest.modelFiles,/^assets\/models\/[a-z0-9_-]+\.glb$/);
      let received = 0;
      startup.waiting('Загрузка техники · 0 / '+models.length);
      const modelFiles = Object.fromEntries(await Promise.all(models.map(async ([name,path]) => {
        const data = await readBytes(path);
        const view = new DataView(data);
        if (view.byteLength<20 || view.getUint32(0,true)!==0x46546c67 ||
            view.getUint32(4,true)!==2 || view.getUint32(8,true)!==view.byteLength) {
          throw new Error('Повреждена 3D-модель '+name);
        }
        received++;
        if (loading) startup.waiting('Загрузка техники · '+received+' / '+models.length);
        return [name,data];
      })));
      const textures = Object.fromEntries(entries(manifest.textures,/^assets\/textures\/[a-zA-Z0-9_-]+\.webp$/)
        .map(([name,path])=>[name,url(path)]));
      const hangarPictures = Object.fromEntries(entries(manifest.hangarPictures,/^assets\/hangar\/[a-z]+\.webp$/)
        .map(([name,path])=>[name,url(path)]));
      const soundFiles={};
      for(const [name,path] of entries(manifest.soundFiles||{},/^assets\/audio\/[a-z-]+\.wav$/)){
        try{soundFiles[name]=url(path);}catch(error){if(!offline)throw error;}
      }
      assets = {models:manifest.models,modelFiles,textures,geometry,hangarPictures,soundFiles,
        paintPreviews:manifest.paintPreviews};
    } catch (error) {
      loading = false;
      for(const address of localURLs) URL.revokeObjectURL(address);
      console.error(error);
      if (offline) startup.offline('Выбери распакованную папку, в которой лежат index.html и assets из одного архива.');
      else startup.fail('Не удалось загрузить модели. Попробуй перезагрузить страницу.');
      return;
    }
    try {
      startup.waiting('Подготовка ангара');
      window.startRubezhGame(assets);
    } catch (error) {
      console.error(error);
      startup.fail('Не удалось запустить игру. Попробуй перезагрузить страницу.');
    }
  }

  if (offline) {
    startup.offline('Выбери распакованную папку «Рубеж». В ней находятся модели и текстуры игры.');
    choose.addEventListener('click',()=>folder.click());
    folder.addEventListener('change',()=>{
      const files = new Map();
      for (const file of folder.files) {
        const relative = file.webkitRelativePath.split('/').slice(1).join('/');
        files.set(relative,file);
      }
      folder.value = '';
      const requireFile = name=>{
        const file = files.get(name);
        if (!file) throw new Error('Нет файла '+name);
        return file;
      };
      void start(async ()=>JSON.parse(await requireFile(manifestFile).text()),name=>requireFile(name).arrayBuffer(),
        name=>URL.createObjectURL(requireFile(name)));
    });
  } else {
    const versioned = path=>path+'?v='+revision;
    async function fetchFile(path) {
      const response = await fetch(versioned(path));
      if (!response.ok) throw new Error('Не загрузился '+path);
      return response;
    }
    void start(async ()=>(await fetchFile(manifestFile)).json(),async name=>(await fetchFile(name)).arrayBuffer(),versioned);
  }
})();
