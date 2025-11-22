const fs = require('fs');
const path = require('path');
const { pool } = require('./connection');

// CSV file path
const CSV_PATH = process.env.CSV_PATH || 'C:\\Users\\USER\\Downloads\\brands.csv';

async function importBrandsFromCSV() {
  try {
    console.log('Starting CSV brand import...');
    
    // Check if CSV file exists
    if (!fs.existsSync(CSV_PATH)) {
      console.error(`CSV file not found at: ${CSV_PATH}`);
      console.error('Please set CSV_PATH environment variable or place the file at the default location.');
      process.exit(1);
    }
    
    console.log(`Using CSV file: ${CSV_PATH}`);

    // Ensure the brands table has all required columns
    console.log('Ensuring brands table has required columns...');
    try {
      await pool.query(`
        ALTER TABLE brands 
        ADD COLUMN IF NOT EXISTS size VARCHAR(50) DEFAULT '750ml',
        ADD COLUMN IF NOT EXISTS ob INTEGER DEFAULT 0,
        ADD COLUMN IF NOT EXISTS invoice_price DECIMAL(15,2) DEFAULT 0,
        ADD COLUMN IF NOT EXISTS mrp_price DECIMAL(15,2) DEFAULT 0,
        ADD COLUMN IF NOT EXISTS selling_price DECIMAL(15,2) DEFAULT 0
      `);
      console.log('✓ Brands table columns verified');
    } catch (error) {
      console.error('Error ensuring brands table columns:', error.message);
      throw error;
    }

    // Get all categories from database
    console.log('Fetching categories from database...');
    const categoryResult = await pool.query(
      'SELECT id, name FROM stock_categories ORDER BY id'
    );
    
    const dbCategoriesById = {};
    const dbCategoriesByName = {};
    categoryResult.rows.forEach(cat => {
      dbCategoriesById[cat.id] = cat.name;
      dbCategoriesByName[cat.name] = cat.id;
    });
    
    console.log(`Found ${categoryResult.rows.length} categories in database:`);
    categoryResult.rows.forEach(cat => {
      console.log(`  - ID ${cat.id}: ${cat.name}`);
    });

    // Create a mapping from CSV category_id to database category_id
    // Based on common patterns in the CSV data
    // CSV category_id -> Database category name -> Database category_id
    const csvToDbCategoryMap = {
      // You may need to adjust these based on your actual data
      // This is a best-guess mapping based on brand names
      7: 'BEER',      // king fisher, tuborg
      43: 'BRANDY',   // AMRUT SILVER CUP VSOP INDIAN BRANDY
      44: 'WHISKY',   // 8 PM, 6 BULLET WHISKY
      45: 'RUM',      // AMRUT TWO INDIES RUM
      46: 'GIN',      // BANGALORE GIN, AMRUT NILGIRIS
      47: 'VODKA',    // ABSOLUT
      48: 'LIQUEUR',  // ABSENTE, AMARO MONTENEGRO
      49: 'RTD',      // BACARDI PLUS, BEAT, BREEZER
      50: 'TEQUILA',  // 1800 TEQUILA
      51: 'WINE',     // 19:59, 35 SOUTH
      52: 'BEER'      // Various beers
    };

    console.log('\nCategory mapping (CSV ID -> DB Category):');
    Object.keys(csvToDbCategoryMap).forEach(csvId => {
      const dbCatName = csvToDbCategoryMap[csvId];
      const dbCatId = dbCategoriesByName[dbCatName];
      if (dbCatId) {
        console.log(`  CSV ID ${csvId} -> ${dbCatName} (DB ID: ${dbCatId})`);
      } else {
        console.warn(`  CSV ID ${csvId} -> ${dbCatName} (NOT FOUND IN DATABASE!)`);
      }
    });

    // Read CSV file
    console.log('Reading CSV file...');
    const csvContent = fs.readFileSync(CSV_PATH, 'utf8');
    const lines = csvContent.split('\n').filter(line => line.trim().length > 0);
    
    console.log(`Found ${lines.length} lines in CSV`);

    // Start transaction
    await pool.query('BEGIN');

    let inserted = 0;
    let updated = 0;
    let skipped = 0;
    let errors = 0;
    const categoryIdMap = {}; // Map CSV category_id to DB category_id

    try {
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) continue;

        // Parse CSV line - format: id, category_id, name, current_count, created_at, size, ob, invoice_price, mrp_price, selling_price
        const parts = line.split(',');
        
        if (parts.length < 10) {
          console.warn(`Skipping line ${i + 1}: Invalid format (expected 10 columns, got ${parts.length})`);
          errors++;
          continue;
        }

        const csvId = parts[0].trim();
        const csvCategoryId = parseInt(parts[1].trim());
        const brandName = parts[2].trim();
        const currentCount = parseInt(parts[3].trim()) || 0;
        const createdAt = parts[4].trim();
        const size = parts[5].trim() || '750ml';
        const ob = parseInt(parts[6].trim()) || 0;
        const invoicePrice = parseFloat(parts[7].trim()) || 0;
        const mrpPrice = parseFloat(parts[8].trim()) || 0;
        const sellingPrice = parseFloat(parts[9].trim()) || 0;

        // Skip if brand name is empty
        if (!brandName) {
          skipped++;
          continue;
        }

        // Map CSV category_id to database category_id
        let dbCategoryId = categoryIdMap[csvCategoryId];
        
        if (!dbCategoryId) {
          // Try to get from the mapping table
          const dbCategoryName = csvToDbCategoryMap[csvCategoryId];
          if (dbCategoryName && dbCategoriesByName[dbCategoryName]) {
            dbCategoryId = dbCategoriesByName[dbCategoryName];
            categoryIdMap[csvCategoryId] = dbCategoryId;
          } else {
            // Try direct match (in case CSV IDs match DB IDs)
            if (dbCategoriesById[csvCategoryId]) {
              dbCategoryId = csvCategoryId;
              categoryIdMap[csvCategoryId] = dbCategoryId;
            } else {
              console.warn(`Category ID ${csvCategoryId} not found in mapping. Skipping brand: ${brandName}`);
              errors++;
              continue;
            }
          }
        }

        // Check if brand already exists in this category
        const existing = await pool.query(
          'SELECT id, current_count FROM brands WHERE category_id = $1 AND name = $2',
          [dbCategoryId, brandName]
        );

        if (existing.rows.length > 0) {
          // Update existing brand if needed
          const existingBrand = existing.rows[0];
          if (existingBrand.current_count !== currentCount || 
              existingBrand.size !== size ||
              existingBrand.ob !== ob ||
              existingBrand.invoice_price !== invoicePrice ||
              existingBrand.mrp_price !== mrpPrice ||
              existingBrand.selling_price !== sellingPrice) {
            await pool.query(
              `UPDATE brands 
               SET current_count = $1, size = $2, ob = $3, 
                   invoice_price = $4, mrp_price = $5, selling_price = $6
               WHERE id = $7`,
              [currentCount, size, ob, invoicePrice, mrpPrice, sellingPrice, existingBrand.id]
            );
            updated++;
          } else {
            skipped++;
          }
          continue;
        }

        // Insert new brand
        try {
          await pool.query(
            `INSERT INTO brands (category_id, name, current_count, size, ob, invoice_price, mrp_price, selling_price, created_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
            [dbCategoryId, brandName, currentCount, size, ob, invoicePrice, mrpPrice, sellingPrice, createdAt || new Date().toISOString()]
          );
          inserted++;
          
          if (inserted % 100 === 0) {
            console.log(`  Processed ${inserted} brands...`);
          }
        } catch (error) {
          if (error.code === '23505') { // Unique violation
            skipped++;
          } else {
            console.error(`Error inserting brand "${brandName}":`, error.message);
            errors++;
          }
        }
      }

      await pool.query('COMMIT');
      
      console.log('\n✓ CSV import completed successfully!');
      console.log(`  - Inserted: ${inserted} brands`);
      console.log(`  - Updated: ${updated} brands`);
      console.log(`  - Skipped (duplicates): ${skipped} brands`);
      console.log(`  - Errors: ${errors} entries`);
      
      process.exit(0);
    } catch (error) {
      await pool.query('ROLLBACK');
      throw error;
    }
  } catch (error) {
    console.error('\n✗ Import failed:', error.message);
    console.error('Full error:', error);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

importBrandsFromCSV();

