use rusqlite::{Connection, OptionalExtension};
use std::sync::Mutex;
use tauri::{Manager, State};

type Database = Mutex<Connection>;

#[tauri::command]
fn load(db: State<Database>) -> Result<Option<String>, String> {
    db.lock()
        .map_err(|e| e.to_string())?
        .query_row("SELECT data FROM notebook WHERE id=1", [], |row| row.get(0))
        .optional()
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn save(db: State<Database>, data: String) -> Result<(), String> {
    db.lock()
        .map_err(|e| e.to_string())?
        .execute("INSERT OR REPLACE INTO notebook VALUES (1, ?1)", [data])
        .map(|_| ())
        .map_err(|e| e.to_string())
}

#[cfg(windows)]
fn write_export(path: &std::path::Path, data: &[u8]) -> std::io::Result<()> {
    use std::io::Write;
    let mut file =
        tempfile::NamedTempFile::new_in(path.parent().unwrap_or(std::path::Path::new(".")))?;
    file.write_all(data)?;
    file.as_file().sync_all()?;
    file.persist(path)?;
    Ok(())
}

#[cfg(windows)]
#[tauri::command]
async fn export_file(
    window: tauri::WebviewWindow,
    request: tauri::ipc::Request<'_>,
) -> Result<Option<String>, String> {
    let tauri::ipc::InvokeBody::Raw(data) = request.body() else {
        return Err("Missing file bytes".into());
    };
    let header = |key: &str| {
        request
            .headers()
            .get(key)
            .and_then(|v| v.to_str().ok())
            .unwrap_or("")
    };
    let extension = header("x-format");
    let kind = match extension {
        "nona" => "Nona Draw notebook",
        "pdf" => "PDF document",
        "png" => "PNG image",
        "svg" => "SVG image",
        _ => return Err("Unsupported file format".into()),
    };
    let name = header("x-name");
    if name.is_empty() || name.contains(['/', '\\', ':']) || data.is_empty() {
        return Err("Invalid export".into());
    }
    let Some(file) = rfd::AsyncFileDialog::new()
        .set_parent(&window)
        .set_title(format!("Nona Draw — Save {kind}"))
        .add_filter(kind, &[extension])
        .set_file_name(format!("{name}.{extension}"))
        .save_file()
        .await
    else {
        return Ok(None);
    };
    let path = file.path();
    if !path
        .extension()
        .is_some_and(|s| s.eq_ignore_ascii_case(extension))
    {
        return Err(format!("Choose a .{extension} filename"));
    }
    write_export(path, data).map_err(|e| e.to_string())?;
    Ok(Some(path.display().to_string()))
}

#[cfg(all(test, windows))]
#[test]
fn export_replaces_only_the_selected_file() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("Drawing.pdf");
    write_export(&path, b"old").unwrap();
    write_export(&path, b"%PDF-test").unwrap();
    assert_eq!(std::fs::read(&path).unwrap(), b"%PDF-test");
    assert_eq!(std::fs::read_dir(dir.path()).unwrap().count(), 1);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default().setup(|app| {
        let dir = app.path().app_data_dir()?;
        std::fs::create_dir_all(&dir)?;
        let db = Connection::open(dir.join("nona.sqlite"))?;
        db.execute(
            "CREATE TABLE IF NOT EXISTS notebook(id INTEGER PRIMARY KEY, data TEXT NOT NULL)",
            [],
        )?;
        app.manage(Mutex::new(db));
        Ok(())
    });
    #[cfg(windows)]
    let builder = builder.invoke_handler(tauri::generate_handler![load, save, export_file]);
    #[cfg(not(windows))]
    let builder = builder.invoke_handler(tauri::generate_handler![load, save]);
    builder
        .run(tauri::generate_context!())
        .expect("Could not run Nona Draw");
}
