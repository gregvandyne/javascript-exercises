// Molecule Workshop's chemistry (labkit/activities/molecule-workshop): atoms, bonds, formulas, which molecule a set of
// bonded atoms is, and a 3D shape to show it in. Pure: no page, no drawing. The build inlines it into the page (the
// "export" words are taken out); tests/unit/labkit-models.test.js loads it as it is.

/**
 * The atoms on the bench: symbol, how many bonds it makes (its valence), its color and size for drawing. `more`: the
 * larger numbers of bonds an atom of the third row and below can also make (sulfur shares 4 pairs in SO2 and 6 in
 * H2SO4, phosphorus 5 in PCl5), only when it has no hydrogen on it (see allowed, below). outer: its outer (valence)
 * electrons, for lone pairs and the Lewis dots.
 */
export const ELEMENTS = {
  H: { valence: 1, outer: 1, color: '#F4F1E6', edge: '#B9B4A3', r: 0.62, name: 'hydrogen' },
  B: { valence: 3, outer: 3, color: '#F2A7A0', edge: '#B76A62', r: 0.86, name: 'boron' },
  C: { valence: 4, outer: 4, color: '#3B3A35', edge: '#141414', r: 0.9, name: 'carbon' },
  N: { valence: 3, outer: 5, color: '#3D7FE0', edge: '#1F4F99', r: 0.86, name: 'nitrogen' },
  O: { valence: 2, outer: 6, color: '#E5483B', edge: '#A12A20', r: 0.84, name: 'oxygen' },
  F: { valence: 1, outer: 7, color: '#9FE06A', edge: '#5C9A2C', r: 0.78, name: 'fluorine' },
  Si: { valence: 4, outer: 4, color: '#C9A66B', edge: '#86683A', r: 1.0, name: 'silicon' },
  P: { valence: 3, more: [5], outer: 5, color: '#FF9A3C', edge: '#B8641A', r: 0.95, name: 'phosphorus' },
  S: { valence: 2, more: [4, 6], outer: 6, color: '#FFD23F', edge: '#C99A00', r: 0.95, name: 'sulfur' },
  Cl: { valence: 1, outer: 7, color: '#3FC08A', edge: '#1F7A52', r: 0.92, name: 'chlorine' },
  As: { valence: 3, more: [5], outer: 5, color: '#B98AD9', edge: '#7A4F9A', r: 1.0, name: 'arsenic' },
  Se: { valence: 2, more: [4, 6], outer: 6, color: '#E0A23A', edge: '#9C6A12', r: 1.0, name: 'selenium' },
  Br: { valence: 1, outer: 7, color: '#B4432F', edge: '#6E2117', r: 0.98, name: 'bromine' },
  I: { valence: 1, outer: 7, color: '#8A4FC2', edge: '#552A80', r: 1.04, name: 'iodine' },
};
export const SYMBOLS = Object.keys(ELEMENTS);

/**
 * The molecules the workshop knows: [key, common name (English; the strings have the others), the formula as people
 * usually write it (NH3, not the sorted H3N), how it is put together]. The last is a short line notation: atoms by
 * symbol, = a double bond and # a triple, ( ) a branch, a digit opens and closes a ring, [H] a hydrogen on its own;
 * every other hydrogen is filled in to each atom's valence. The sorted formula and the signature (below) are worked out
 * from it, so two molecules with one formula (isomers) are told apart and nothing is typed twice.
 */
const NAMES = [
  // elements
  ['hydrogen', 'Hydrogen', 'H2', '[H][H]'], ['oxygen', 'Oxygen', 'O2', 'O=O'], ['nitrogen', 'Nitrogen', 'N2', 'N#N'],
  ['fluorine', 'Fluorine', 'F2', 'FF'], ['chlorine', 'Chlorine', 'Cl2', 'ClCl'], ['bromine', 'Bromine', 'Br2', 'BrBr'],
  ['iodine', 'Iodine', 'I2', 'II'],
  // small molecules without carbon (and a few with one carbon and no hydrogen)
  ['water', 'Water', 'H2O', 'O'], ['peroxide', 'Hydrogen peroxide', 'H2O2', 'OO'], ['ammonia', 'Ammonia', 'NH3', 'N'],
  ['hydrazine', 'Hydrazine', 'N2H4', 'NN'], ['diazene', 'Diazene', 'N2H2', 'N=N'], ['hydroxylamine', 'Hydroxylamine', 'NH2OH', 'NO'],
  ['nitroxyl', 'Nitroxyl', 'HNO', 'N=O'], ['methane', 'Methane', 'CH4', 'C'], ['hcl', 'Hydrogen chloride', 'HCl', 'Cl'],
  ['hf', 'Hydrogen fluoride', 'HF', 'F'], ['hbr', 'Hydrogen bromide', 'HBr', 'Br'], ['hi', 'Hydrogen iodide', 'HI', 'I'],
  ['h2s', 'Hydrogen sulfide', 'H2S', 'S'], ['phosphine', 'Phosphine', 'PH3', 'P'], ['co2', 'Carbon dioxide', 'CO2', 'O=C=O'],
  ['hcn', 'Hydrogen cyanide', 'HCN', 'C#N'], ['cs2', 'Carbon disulfide', 'CS2', 'S=C=S'],
  ['hocl', 'Hypochlorous acid', 'HOCl', 'OCl'], ['of2', 'Oxygen difluoride', 'OF2', 'FOF'],
  ['nf3', 'Nitrogen trifluoride', 'NF3', 'FN(F)F'], ['ncl3', 'Nitrogen trichloride', 'NCl3', 'ClN(Cl)Cl'],
  ['pcl3', 'Phosphorus trichloride', 'PCl3', 'ClP(Cl)Cl'], ['cl2o', 'Dichlorine monoxide', 'Cl2O', 'ClOCl'],
  ['scl2', 'Sulfur dichloride', 'SCl2', 'ClSCl'],
  // one carbon
  ['methanol', 'Methanol', 'CH3OH', 'CO'], ['formaldehyde', 'Formaldehyde', 'CH2O', 'C=O'],
  ['formic', 'Formic acid', 'HCOOH', 'C(=O)O'], ['chloromethane', 'Chloromethane', 'CH3Cl', 'CCl'],
  ['dcm', 'Dichloromethane', 'CH2Cl2', 'ClCCl'], ['chloroform', 'Chloroform', 'CHCl3', 'ClC(Cl)Cl'],
  ['ccl4', 'Carbon tetrachloride', 'CCl4', 'ClC(Cl)(Cl)Cl'], ['fluoromethane', 'Fluoromethane', 'CH3F', 'CF'],
  ['cf4', 'Carbon tetrafluoride', 'CF4', 'FC(F)(F)F'], ['bromomethane', 'Bromomethane', 'CH3Br', 'CBr'],
  ['iodomethane', 'Iodomethane', 'CH3I', 'CI'], ['methylamine', 'Methylamine', 'CH3NH2', 'CN'],
  ['methanethiol', 'Methanethiol', 'CH3SH', 'CS'], ['phosgene', 'Phosgene', 'COCl2', 'ClC(Cl)=O'],
  ['urea', 'Urea', 'CO(NH2)2', 'NC(N)=O'], ['carbonic', 'Carbonic acid', 'H2CO3', 'OC(O)=O'],
  ['formamide', 'Formamide', 'HCONH2', 'NC=O'], ['clcn', 'Cyanogen chloride', 'ClCN', 'ClC#N'],
  ['methanimine', 'Methanimine', 'CH2NH', 'C=N'],
  // two carbons
  ['ethane', 'Ethane', 'C2H6', 'CC'], ['ethene', 'Ethene', 'C2H4', 'C=C'], ['ethyne', 'Ethyne', 'C2H2', 'C#C'],
  ['ethanol', 'Ethanol', 'C2H5OH', 'CCO'], ['ether', 'Dimethyl ether', 'CH3OCH3', 'COC'],
  ['acetaldehyde', 'Acetaldehyde', 'CH3CHO', 'CC=O'], ['acetic', 'Acetic acid', 'CH3COOH', 'CC(=O)O'],
  ['methylformate', 'Methyl formate', 'HCOOCH3', 'COC=O'], ['glycol', 'Ethylene glycol', 'HOCH2CH2OH', 'OCCO'],
  ['ethylamine', 'Ethylamine', 'C2H5NH2', 'CCN'], ['dimethylamine', 'Dimethylamine', '(CH3)2NH', 'CNC'],
  ['acetonitrile', 'Acetonitrile', 'CH3CN', 'CC#N'], ['vinylchloride', 'Vinyl chloride', 'C2H3Cl', 'C=CCl'],
  ['chloroethane', 'Chloroethane', 'C2H5Cl', 'CCCl'], ['dce11', '1,1-Dichloroethane', 'CH3CHCl2', 'CC(Cl)Cl'],
  ['dce12', '1,2-Dichloroethane', 'ClCH2CH2Cl', 'ClCCCl'], ['acetamide', 'Acetamide', 'CH3CONH2', 'CC(N)=O'],
  ['ethanethiol', 'Ethanethiol', 'C2H5SH', 'CCS'], ['dms', 'Dimethyl sulfide', '(CH3)2S', 'CSC'],
  ['cyanogen', 'Cyanogen', 'C2N2', 'N#CC#N'], ['ketene', 'Ketene', 'CH2CO', 'C=C=O'],
  ['oxirane', 'Ethylene oxide', 'C2H4O', 'C1CO1'], ['glycine', 'Glycine', 'NH2CH2COOH', 'NCC(=O)O'],
  ['oxalic', 'Oxalic acid', 'HOOCCOOH', 'OC(=O)C(=O)O'], ['glyoxal', 'Glyoxal', 'OHCCHO', 'O=CC=O'],
  // three carbons
  ['propane', 'Propane', 'C3H8', 'CCC'], ['propene', 'Propene', 'C3H6', 'C=CC'], ['propyne', 'Propyne', 'C3H4', 'C#CC'],
  ['allene', 'Allene', 'C3H4', 'C=C=C'], ['cyclopropane', 'Cyclopropane', 'C3H6', 'C1CC1'],
  ['propanol1', '1-Propanol', 'C3H7OH', 'CCCO'], ['propanol2', '2-Propanol', '(CH3)2CHOH', 'CC(C)O'],
  ['methoxyethane', 'Methoxyethane', 'CH3OC2H5', 'CCOC'], ['acetone', 'Acetone', 'CH3COCH3', 'CC(C)=O'],
  ['propanal', 'Propanal', 'C2H5CHO', 'CCC=O'], ['propanoic', 'Propanoic acid', 'C2H5COOH', 'CCC(=O)O'],
  ['glycerol', 'Glycerol', 'C3H5(OH)3', 'OCC(O)CO'], ['alanine', 'Alanine', 'C3H7NO2', 'CC(N)C(=O)O'],
  ['acrylonitrile', 'Acrylonitrile', 'CH2CHCN', 'C=CC#N'], ['trimethylamine', 'Trimethylamine', '(CH3)3N', 'CN(C)C'],
  ['lactic', 'Lactic acid', 'C3H6O3', 'CC(O)C(=O)O'], ['methylacetate', 'Methyl acetate', 'CH3COOCH3', 'CC(=O)OC'],
  ['acrolein', 'Acrolein', 'CH2CHCHO', 'C=CC=O'],
  // four carbons
  ['butane', 'Butane', 'C4H10', 'CCCC'], ['isobutane', 'Isobutane', 'C4H10', 'CC(C)C'], ['butene1', '1-Butene', 'C4H8', 'C=CCC'],
  ['butene2', '2-Butene', 'C4H8', 'CC=CC'], ['isobutene', 'Isobutene', 'C4H8', 'C=C(C)C'],
  ['cyclobutane', 'Cyclobutane', 'C4H8', 'C1CCC1'], ['butadiene', '1,3-Butadiene', 'C4H6', 'C=CC=C'],
  ['butanol1', '1-Butanol', 'C4H9OH', 'CCCCO'], ['tbutanol', 'tert-Butanol', '(CH3)3COH', 'CC(C)(C)O'],
  ['diethylether', 'Diethyl ether', '(C2H5)2O', 'CCOCC'], ['butanone', 'Butanone', 'C4H8O', 'CCC(C)=O'],
  ['butanoic', 'Butanoic acid', 'C3H7COOH', 'CCCC(=O)O'], ['ethylacetate', 'Ethyl acetate', 'CH3COOC2H5', 'CCOC(C)=O'],
  // five carbons
  ['pentane', 'Pentane', 'C5H12', 'CCCCC'], ['isopentane', 'Isopentane', 'C5H12', 'CCC(C)C'],
  ['neopentane', 'Neopentane', 'C5H12', 'CC(C)(C)C'], ['cyclopentane', 'Cyclopentane', 'C5H10', 'C1CCCC1'],
  ['furan', 'Furan', 'C4H4O', 'C1=CC=CO1'], ['pyridine', 'Pyridine', 'C5H5N', 'C1=CC=NC=C1'],
  // six carbons and more
  ['hexane', 'Hexane', 'C6H14', 'CCCCCC'], ['methylpentane2', '2-Methylpentane', 'C6H14', 'CC(C)CCC'],
  ['methylpentane3', '3-Methylpentane', 'C6H14', 'CCC(C)CC'], ['dimethylbutane22', '2,2-Dimethylbutane', 'C6H14', 'CC(C)(C)CC'],
  ['dimethylbutane23', '2,3-Dimethylbutane', 'C6H14', 'CC(C)C(C)C'], ['cyclohexane', 'Cyclohexane', 'C6H12', 'C1CCCCC1'],
  ['benzene', 'Benzene', 'C6H6', 'C1=CC=CC=C1'], ['phenol', 'Phenol', 'C6H5OH', 'OC1=CC=CC=C1'],
  ['toluene', 'Toluene', 'C6H5CH3', 'CC1=CC=CC=C1'], ['aniline', 'Aniline', 'C6H5NH2', 'NC1=CC=CC=C1'],
  ['chlorobenzene', 'Chlorobenzene', 'C6H5Cl', 'ClC1=CC=CC=C1'], ['benzoic', 'Benzoic acid', 'C6H5COOH', 'OC(=O)C1=CC=CC=C1'],
  ['octane', 'Octane', 'C8H18', 'CCCCCCCC'], ['aspirin', 'Aspirin', 'C9H8O4', 'CC(=O)OC1=CC=CC=C1C(=O)O'],
  ['caffeine', 'Caffeine', 'C8H10N4O2', 'CN1C=NC2=C1C(=O)N(C)C(=O)N2C'],
  // more small molecules without carbon
  ['clf', 'Chlorine monofluoride', 'ClF', 'ClF'], ['brf', 'Bromine monofluoride', 'BrF', 'BrF'], ['brcl', 'Bromine monochloride', 'BrCl', 'BrCl'],
  ['icl', 'Iodine monochloride', 'ICl', 'ICl'], ['ibr', 'Iodine monobromide', 'IBr', 'IBr'], ['if', 'Iodine monofluoride', 'IF', 'IF'],
  ['hobr', 'Hypobromous acid', 'HOBr', 'OBr'], ['hoi', 'Hypoiodous acid', 'HOI', 'OI'], ['hof', 'Hypofluorous acid', 'HOF', 'OF'],
  ['hno2', 'Nitrous acid', 'HNO2', 'ON=O'], ['chloramine', 'Chloramine', 'NH2Cl', 'NCl'], ['dichloramine', 'Dichloramine', 'NHCl2', 'ClNCl'],
  ['n2f2', 'Dinitrogen difluoride', 'N2F2', 'FN=NF'], ['sf2', 'Sulfur difluoride', 'SF2', 'FSF'], ['s2cl2', 'Disulfur dichloride', 'S2Cl2', 'ClSSCl'],
  ['disulfane', 'Hydrogen disulfide', 'H2S2', 'SS'], ['pf3', 'Phosphorus trifluoride', 'PF3', 'FP(F)F'], ['pbr3', 'Phosphorus tribromide', 'PBr3', 'BrP(Br)Br'],
  ['pi3', 'Phosphorus triiodide', 'PI3', 'IP(I)I'], ['diphosphine', 'Diphosphine', 'P2H4', 'PP'],
  // one carbon, more
  ['ocs', 'Carbonyl sulfide', 'OCS', 'O=C=S'], ['cbr4', 'Carbon tetrabromide', 'CBr4', 'BrC(Br)(Br)Br'], ['ci4', 'Carbon tetraiodide', 'CI4', 'IC(I)(I)I'],
  ['brcn', 'Cyanogen bromide', 'BrCN', 'BrC#N'], ['fcn', 'Cyanogen fluoride', 'FCN', 'FC#N'], ['icn', 'Cyanogen iodide', 'ICN', 'IC#N'],
  ['cof2', 'Carbonyl fluoride', 'COF2', 'FC(F)=O'], ['thiophosgene', 'Thiophosgene', 'CSCl2', 'ClC(Cl)=S'], ['thiourea', 'Thiourea', 'CS(NH2)2', 'NC(N)=S'],
  ['cyanamide', 'Cyanamide', 'NH2CN', 'NC#N'], ['isocyanic', 'Isocyanic acid', 'HNCO', 'N=C=O'], ['isothiocyanic', 'Isothiocyanic acid', 'HNCS', 'N=C=S'],
  ['methanediol', 'Methanediol', 'CH2(OH)2', 'OCO'], ['performic', 'Performic acid', 'HCOOOH', 'OOC=O'], ['thioformaldehyde', 'Thioformaldehyde', 'CH2S', 'C=S'],
  ['fluoroform', 'Fluoroform', 'CHF3', 'FC(F)F'], ['dfm', 'Difluoromethane', 'CH2F2', 'FCF'], ['bromoform', 'Bromoform', 'CHBr3', 'BrC(Br)Br'],
  ['dibromomethane', 'Dibromomethane', 'CH2Br2', 'BrCBr'], ['iodoform', 'Iodoform', 'CHI3', 'IC(I)I'], ['diiodomethane', 'Diiodomethane', 'CH2I2', 'ICI'],
  ['cfc12', 'Dichlorodifluoromethane', 'CCl2F2', 'FC(F)(Cl)Cl'], ['cfc11', 'Trichlorofluoromethane', 'CCl3F', 'FC(Cl)(Cl)Cl'],
  ['hcfc22', 'Chlorodifluoromethane', 'CHClF2', 'FC(F)Cl'], ['chlorofluoromethane', 'Chlorofluoromethane', 'CH2ClF', 'FCCl'],
  ['bromochloromethane', 'Bromochloromethane', 'CH2BrCl', 'BrCCl'], ['methylhydrazine', 'Methylhydrazine', 'CH3NHNH2', 'CNN'],
  ['nitrosomethane', 'Nitrosomethane', 'CH3NO', 'CN=O'], ['methylphosphine', 'Methylphosphine', 'CH3PH2', 'CP'],
  // two and three carbons, more
  ['halothane', 'Halothane', 'C2HBrClF3', 'FC(F)(F)C(Cl)Br'], ['pce', 'Tetrachloroethene', 'C2Cl4', 'ClC(Cl)=C(Cl)Cl'], ['tce', 'Trichloroethene', 'C2HCl3', 'ClC=C(Cl)Cl'],
  ['tca', '1,1,1-Trichloroethane', 'CH3CCl3', 'CC(Cl)(Cl)Cl'], ['bromoethane', 'Bromoethane', 'C2H5Br', 'CCBr'], ['iodoethane', 'Iodoethane', 'C2H5I', 'CCI'],
  ['fluoroethane', 'Fluoroethane', 'C2H5F', 'CCF'], ['vinylfluoride', 'Vinyl fluoride', 'C2H3F', 'C=CF'], ['vinylidenechloride', 'Vinylidene chloride', 'C2H2Cl2', 'C=C(Cl)Cl'],
  ['dce12ene', '1,2-Dichloroethene', 'C2H2Cl2', 'ClC=CCl'], ['tfe', 'Tetrafluoroethene', 'C2F4', 'FC(F)=C(F)F'], ['chloropropane1', '1-Chloropropane', 'C3H7Cl', 'CCCCl'],
  ['chloropropane2', '2-Chloropropane', 'C3H7Cl', 'CC(C)Cl'], ['allylchloride', 'Allyl chloride', 'C3H5Cl', 'C=CCCl'],
  ['ethylformate', 'Ethyl formate', 'HCOOC2H5', 'CCOC=O'], ['methylpropanoate', 'Methyl propanoate', 'C2H5COOCH3', 'CCC(=O)OC'],
  ['vinylacetate', 'Vinyl acetate', 'CH3COOC2H3', 'CC(=O)OC=C'], ['aceticanhydride', 'Acetic anhydride', '(CH3CO)2O', 'CC(=O)OC(C)=O'],
  ['propyleneglycol', 'Propylene glycol', 'C3H8O2', 'CC(O)CO'], ['allylalcohol', 'Allyl alcohol', 'C3H5OH', 'C=CCO'], ['propargylalcohol', 'Propargyl alcohol', 'C3H3OH', 'C#CCO'],
  ['oxetane', 'Oxetane', 'C3H6O', 'C1COC1'], ['crotonaldehyde', 'Crotonaldehyde', 'C4H6O', 'CC=CC=O'], ['mvk', 'Methyl vinyl ketone', 'C4H6O', 'C=CC(C)=O'],
  ['acrylic', 'Acrylic acid', 'C2H3COOH', 'C=CC(=O)O'], ['pyruvic', 'Pyruvic acid', 'C3H4O3', 'CC(=O)C(=O)O'], ['malonic', 'Malonic acid', 'C3H4O4', 'OC(=O)CC(=O)O'],
  ['glycolic', 'Glycolic acid', 'C2H4O3', 'OCC(=O)O'], ['peracetic', 'Peracetic acid', 'C2H4O3', 'CC(=O)OO'], ['glyoxylic', 'Glyoxylic acid', 'C2H2O3', 'O=CC(=O)O'],
  ['glyceraldehyde', 'Glyceraldehyde', 'C3H6O3', 'OCC(O)C=O'], ['dha', 'Dihydroxyacetone', 'C3H6O3', 'OCC(=O)CO'], ['hydroxyacetone', 'Hydroxyacetone', 'C3H6O2', 'CC(=O)CO'],
  ['propylamine', 'Propylamine', 'C3H7NH2', 'CCCN'], ['isopropylamine', 'Isopropylamine', 'C3H7NH2', 'CC(C)N'], ['ethylenediamine', 'Ethylenediamine', 'C2H4(NH2)2', 'NCCN'],
  ['ethanolamine', 'Ethanolamine', 'C2H7NO', 'NCCO'], ['aziridine', 'Aziridine', 'C2H5N', 'C1CN1'], ['azetidine', 'Azetidine', 'C3H7N', 'C1CNC1'],
  ['thiirane', 'Thiirane', 'C2H4S', 'C1CS1'], ['dmds', 'Dimethyl disulfide', 'CH3SSCH3', 'CSSC'], ['dmf', 'Dimethylformamide', 'C3H7NO', 'CN(C)C=O'],
  ['nma', 'N-Methylacetamide', 'C3H7NO', 'CNC(C)=O'], ['propanamide', 'Propanamide', 'C3H7NO', 'CCC(N)=O'], ['acrylamide', 'Acrylamide', 'C3H5NO', 'C=CC(N)=O'],
  ['propionitrile', 'Propionitrile', 'C2H5CN', 'CCC#N'], ['malononitrile', 'Malononitrile', 'CH2(CN)2', 'N#CCC#N'], ['methylisocyanate', 'Methyl isocyanate', 'CH3NCO', 'CN=C=O'],
  ['trimethylphosphine', 'Trimethylphosphine', '(CH3)3P', 'CP(C)C'], ['betaalanine', 'Beta-alanine', 'C3H7NO2', 'NCCC(=O)O'], ['sarcosine', 'Sarcosine', 'C3H7NO2', 'CNCC(=O)O'],
  ['cyclopropene', 'Cyclopropene', 'C3H4', 'C1=CC1'],
  // four and five carbons, more
  ['butanol2', '2-Butanol', 'C4H9OH', 'CCC(C)O'], ['isobutanol', 'Isobutanol', 'C4H9OH', 'CC(C)CO'], ['pentanol1', '1-Pentanol', 'C5H11OH', 'CCCCCO'],
  ['mtbe', 'Methyl tert-butyl ether', 'C5H12O', 'COC(C)(C)C'], ['thf', 'Tetrahydrofuran', 'C4H8O', 'C1CCOC1'], ['dioxane', '1,4-Dioxane', 'C4H8O2', 'C1COCCO1'],
  ['thp', 'Tetrahydropyran', 'C5H10O', 'C1CCOCC1'], ['butanal', 'Butanal', 'C3H7CHO', 'CCCC=O'], ['isobutanal', 'Isobutyraldehyde', 'C4H8O', 'CC(C)C=O'],
  ['pentanal', 'Pentanal', 'C4H9CHO', 'CCCCC=O'], ['pentanone2', '2-Pentanone', 'C5H10O', 'CCCC(C)=O'], ['pentanone3', '3-Pentanone', 'C5H10O', 'CCC(=O)CC'],
  ['succinic', 'Succinic acid', 'C4H6O4', 'OC(=O)CCC(=O)O'], ['isobutyric', 'Isobutyric acid', 'C4H8O2', 'CC(C)C(=O)O'], ['pentanoic', 'Pentanoic acid', 'C4H9COOH', 'CCCCC(=O)O'],
  ['acetylacetone', 'Acetylacetone', 'C5H8O2', 'CC(=O)CC(C)=O'], ['diacetyl', 'Diacetyl', 'C4H6O2', 'CC(=O)C(C)=O'], ['tartaric', 'Tartaric acid', 'C4H6O6', 'OC(C(O)C(=O)O)C(=O)O'],
  ['fumaric', 'Fumaric acid', 'C4H4O4', 'OC(=O)C=CC(=O)O'], ['ribose', 'Ribose (open chain)', 'C5H10O5', 'OCC(O)C(O)C(O)C=O'],
  ['diethylamine', 'Diethylamine', '(C2H5)2NH', 'CCNCC'], ['pyrrolidine', 'Pyrrolidine', 'C4H9N', 'C1CCNC1'], ['piperidine', 'Piperidine', 'C5H11N', 'C1CCNCC1'],
  ['morpholine', 'Morpholine', 'C4H9NO', 'C1COCCN1'], ['piperazine', 'Piperazine', 'C4H10N2', 'C1CNCCN1'], ['pyrrole', 'Pyrrole', 'C4H5N', 'C1=CNC=C1'],
  ['imidazole', 'Imidazole', 'C3H4N2', 'C1=CN=CN1'], ['pyrazole', 'Pyrazole', 'C3H4N2', 'C1=CNN=C1'], ['pyrimidine', 'Pyrimidine', 'C4H4N2', 'C1=CN=CN=C1'],
  ['pyrazine', 'Pyrazine', 'C4H4N2', 'C1=CN=CC=N1'], ['pyridazine', 'Pyridazine', 'C4H4N2', 'C1=CC=NN=C1'], ['thiophene', 'Thiophene', 'C4H4S', 'C1=CSC=C1'],
  ['gaba', 'GABA', 'C4H9NO2', 'NCCCC(=O)O'],
  ['pentene1', '1-Pentene', 'C5H10', 'C=CCCC'], ['pentene2', '2-Pentene', 'C5H10', 'CC=CCC'], ['mb2ene1', '2-Methyl-1-butene', 'C5H10', 'C=C(C)CC'],
  ['mb2ene2', '2-Methyl-2-butene', 'C5H10', 'CC=C(C)C'], ['mb3ene1', '3-Methyl-1-butene', 'C5H10', 'C=CC(C)C'], ['butyne1', '1-Butyne', 'C4H6', 'C#CCC'],
  ['butyne2', '2-Butyne', 'C4H6', 'CC#CC'], ['isoprene', 'Isoprene', 'C5H8', 'C=CC(C)=C'], ['diacetylene', 'Diacetylene', 'C4H2', 'C#CC#C'],
  ['vinylacetylene', 'Vinylacetylene', 'C4H4', 'C=CC#C'], ['cyclobutene', 'Cyclobutene', 'C4H6', 'C1=CCC1'], ['cyclopentene', 'Cyclopentene', 'C5H8', 'C1=CCCC1'],
  // six carbons and more, more
  ['heptane', 'Heptane', 'C7H16', 'CCCCCCC'], ['methylhexane2', '2-Methylhexane', 'C7H16', 'CC(C)CCCC'], ['methylhexane3', '3-Methylhexane', 'C7H16', 'CCC(C)CCC'],
  ['dmp22', '2,2-Dimethylpentane', 'C7H16', 'CC(C)(C)CCC'], ['dmp23', '2,3-Dimethylpentane', 'C7H16', 'CC(C)C(C)CC'], ['dmp24', '2,4-Dimethylpentane', 'C7H16', 'CC(C)CC(C)C'],
  ['dmp33', '3,3-Dimethylpentane', 'C7H16', 'CCC(C)(C)CC'], ['ethylpentane3', '3-Ethylpentane', 'C7H16', 'CCC(CC)CC'], ['tmb223', '2,2,3-Trimethylbutane', 'C7H16', 'CC(C)(C)C(C)C'],
  ['isooctane', 'Isooctane', 'C8H18', 'CC(C)CC(C)(C)C'], ['nonane', 'Nonane', 'C9H20', 'CCCCCCCCC'], ['decane', 'Decane', 'C10H22', 'CCCCCCCCCC'],
  ['hexene1', '1-Hexene', 'C6H12', 'C=CCCCC'], ['cyclohexene', 'Cyclohexene', 'C6H10', 'C1=CCCCC1'], ['chd13', '1,3-Cyclohexadiene', 'C6H8', 'C1=CC=CCC1'],
  ['chd14', '1,4-Cyclohexadiene', 'C6H8', 'C1=CCC=CC1'], ['methylcyclopentane', 'Methylcyclopentane', 'C6H12', 'CC1CCCC1'], ['methylcyclohexane', 'Methylcyclohexane', 'C7H14', 'CC1CCCCC1'],
  ['cycloheptane', 'Cycloheptane', 'C7H14', 'C1CCCCCC1'], ['cyclooctane', 'Cyclooctane', 'C8H16', 'C1CCCCCCC1'], ['limonene', 'Limonene', 'C10H16', 'CC1=CCC(CC1)C(C)=C'],
  ['menthol', 'Menthol', 'C10H20O', 'CC(C)C1CCC(C)CC1O'], ['triethylamine', 'Triethylamine', '(C2H5)3N', 'CCN(CC)CC'], ['ethylbutyrate', 'Ethyl butyrate', 'C6H12O2', 'CCCC(=O)OCC'],
  ['isoamylacetate', 'Isoamyl acetate', 'C7H14O2', 'CC(C)CCOC(C)=O'], ['citric', 'Citric acid', 'C6H8O7', 'OC(=O)CC(O)(CC(=O)O)C(=O)O'],
  ['glucose', 'Glucose (open chain)', 'C6H12O6', 'OCC(O)C(O)C(O)C(O)C=O'], ['fructose', 'Fructose (open chain)', 'C6H12O6', 'OCC(O)C(O)C(O)C(=O)CO'],
  // rings with benzene and friends
  ['oxylene', 'o-Xylene', 'C8H10', 'CC1=CC=CC=C1C'], ['mxylene', 'm-Xylene', 'C8H10', 'CC1=CC=CC(C)=C1'], ['pxylene', 'p-Xylene', 'C8H10', 'CC1=CC=C(C)C=C1'],
  ['ethylbenzene', 'Ethylbenzene', 'C8H10', 'CCC1=CC=CC=C1'], ['styrene', 'Styrene', 'C8H8', 'C=CC1=CC=CC=C1'], ['phenylacetylene', 'Phenylacetylene', 'C8H6', 'C#CC1=CC=CC=C1'],
  ['naphthalene', 'Naphthalene', 'C10H8', 'C1=CC=C2C=CC=CC2=C1'], ['biphenyl', 'Biphenyl', 'C12H10', 'C1=CC=C(C=C1)C1=CC=CC=C1'],
  ['fluorobenzene', 'Fluorobenzene', 'C6H5F', 'FC1=CC=CC=C1'], ['bromobenzene', 'Bromobenzene', 'C6H5Br', 'BrC1=CC=CC=C1'], ['iodobenzene', 'Iodobenzene', 'C6H5I', 'IC1=CC=CC=C1'],
  ['benzylchloride', 'Benzyl chloride', 'C6H5CH2Cl', 'ClCC1=CC=CC=C1'], ['benzylalcohol', 'Benzyl alcohol', 'C6H5CH2OH', 'OCC1=CC=CC=C1'], ['anisole', 'Anisole', 'C6H5OCH3', 'COC1=CC=CC=C1'],
  ['pcresol', 'p-Cresol', 'C7H8O', 'CC1=CC=C(O)C=C1'], ['benzaldehyde', 'Benzaldehyde', 'C6H5CHO', 'O=CC1=CC=CC=C1'], ['acetophenone', 'Acetophenone', 'C8H8O', 'CC(=O)C1=CC=CC=C1'],
  ['benzonitrile', 'Benzonitrile', 'C6H5CN', 'N#CC1=CC=CC=C1'], ['benzamide', 'Benzamide', 'C6H5CONH2', 'NC(=O)C1=CC=CC=C1'],
  ['odcb', '1,2-Dichlorobenzene', 'C6H4Cl2', 'ClC1=CC=CC=C1Cl'], ['mdcb', '1,3-Dichlorobenzene', 'C6H4Cl2', 'ClC1=CC=CC(Cl)=C1'], ['pdcb', '1,4-Dichlorobenzene', 'C6H4Cl2', 'ClC1=CC=C(Cl)C=C1'],
  ['catechol', 'Catechol', 'C6H4(OH)2', 'OC1=CC=CC=C1O'], ['resorcinol', 'Resorcinol', 'C6H4(OH)2', 'OC1=CC=CC(O)=C1'], ['hydroquinone', 'Hydroquinone', 'C6H4(OH)2', 'OC1=CC=C(O)C=C1'],
  ['benzoquinone', 'Benzoquinone', 'C6H4O2', 'O=C1C=CC(=O)C=C1'], ['salicylic', 'Salicylic acid', 'C7H6O3', 'OC(=O)C1=CC=CC=C1O'],
  ['terephthalic', 'Terephthalic acid', 'C8H6O4', 'OC(=O)C1=CC=C(C=C1)C(=O)O'], ['methylsalicylate', 'Methyl salicylate', 'C8H8O3', 'COC(=O)C1=CC=CC=C1O'],
  ['vanillin', 'Vanillin', 'C8H8O3', 'COC1=CC(C=O)=CC=C1O'], ['cinnamaldehyde', 'Cinnamaldehyde', 'C9H8O', 'O=CC=CC1=CC=CC=C1'],
  ['paracetamol', 'Paracetamol', 'C8H9NO2', 'CC(=O)NC1=CC=C(O)C=C1'], ['ibuprofen', 'Ibuprofen', 'C13H18O2', 'CC(C)CC1=CC=C(C=C1)C(C)C(=O)O'],
  ['indole', 'Indole', 'C8H7N', 'C1=CC=C2C(=C1)C=CN2'], ['nicotine', 'Nicotine', 'C10H14N2', 'CN1CCCC1C1=CN=CC=C1'], ['dopamine', 'Dopamine', 'C8H11NO2', 'NCCC1=CC=C(O)C(O)=C1'],
  ['histamine', 'Histamine', 'C5H9N3', 'NCCC1=CN=CN1'], ['serotonin', 'Serotonin', 'C10H12N2O', 'NCCC1=CNC2=C1C=C(O)C=C2'],
  ['thymine', 'Thymine', 'C5H6N2O2', 'CC1=CNC(=O)NC1=O'], ['uracil', 'Uracil', 'C4H4N2O2', 'O=C1C=CNC(=O)N1'], ['cytosine', 'Cytosine', 'C4H5N3O', 'NC1=NC(=O)NC=C1'],
  ['adenine', 'Adenine', 'C5H5N5', 'NC1=C2N=CNC2=NC=N1'], ['guanine', 'Guanine', 'C5H5N5O', 'NC1=NC2=C(N=CN2)C(=O)N1'], ['theobromine', 'Theobromine', 'C7H8N4O2', 'CN1C=NC2=C1C(=O)NC(=O)N2C'],
  // amino acids (no left- or right-handed forms: the workshop builds flat drawings)
  ['serine', 'Serine', 'C3H7NO3', 'NC(CO)C(=O)O'], ['cysteine', 'Cysteine', 'C3H7NO2S', 'NC(CS)C(=O)O'], ['valine', 'Valine', 'C5H11NO2', 'CC(C)C(N)C(=O)O'],
  ['leucine', 'Leucine', 'C6H13NO2', 'CC(C)CC(N)C(=O)O'], ['isoleucine', 'Isoleucine', 'C6H13NO2', 'CCC(C)C(N)C(=O)O'], ['threonine', 'Threonine', 'C4H9NO3', 'CC(O)C(N)C(=O)O'],
  ['aspartic', 'Aspartic acid', 'C4H7NO4', 'NC(CC(=O)O)C(=O)O'], ['glutamic', 'Glutamic acid', 'C5H9NO4', 'NC(CCC(=O)O)C(=O)O'], ['asparagine', 'Asparagine', 'C4H8N2O3', 'NC(=O)CC(N)C(=O)O'],
  ['glutamine', 'Glutamine', 'C5H10N2O3', 'NC(=O)CCC(N)C(=O)O'], ['phenylalanine', 'Phenylalanine', 'C9H11NO2', 'NC(CC1=CC=CC=C1)C(=O)O'],
  ['tyrosine', 'Tyrosine', 'C9H11NO3', 'NC(CC1=CC=C(O)C=C1)C(=O)O'], ['proline', 'Proline', 'C5H9NO2', 'OC(=O)C1CCCN1'], ['lysine', 'Lysine', 'C6H14N2O2', 'NCCCCC(N)C(=O)O'],
  ['methionine', 'Methionine', 'C5H11NO2S', 'CSCCC(N)C(=O)O'], ['histidine', 'Histidine', 'C6H9N3O2', 'NC(CC1=CN=CN1)C(=O)O'],
  ['tryptophan', 'Tryptophan', 'C11H12N2O2', 'NC(CC1=CNC2=CC=CC=C12)C(=O)O'], ['arginine', 'Arginine', 'C6H14N4O2', 'NC(CCCNC(N)=N)C(=O)O'],
  // boron and silicon (boron makes three bonds and keeps no lone pair; silicon four, like carbon)
  ['borane', 'Borane', 'BH3', 'B'], ['bf3', 'Boron trifluoride', 'BF3', 'FB(F)F'], ['bcl3', 'Boron trichloride', 'BCl3', 'ClB(Cl)Cl'],
  ['bbr3', 'Boron tribromide', 'BBr3', 'BrB(Br)Br'], ['bi3', 'Boron triiodide', 'BI3', 'IB(I)I'], ['boric', 'Boric acid', 'B(OH)3', 'OB(O)O'],
  ['trimethylborane', 'Trimethylborane', 'B(CH3)3', 'CB(C)C'], ['trimethylborate', 'Trimethyl borate', 'B(OCH3)3', 'COB(OC)OC'],
  ['difluoroborane', 'Difluoroborane', 'BHF2', 'FBF'], ['aminoborane', 'Aminoborane', 'BH2NH2', 'BN'], ['borazine', 'Borazine (drawn with single bonds)', 'B3N3H6', 'B1NBNBN1'],
  ['silane', 'Silane', 'SiH4', '[Si]'], ['disilane', 'Disilane', 'Si2H6', '[Si][Si]'], ['trisilane', 'Trisilane', 'Si3H8', '[Si][Si][Si]'],
  ['sif4', 'Silicon tetrafluoride', 'SiF4', 'F[Si](F)(F)F'], ['sicl4', 'Silicon tetrachloride', 'SiCl4', 'Cl[Si](Cl)(Cl)Cl'],
  ['sibr4', 'Silicon tetrabromide', 'SiBr4', 'Br[Si](Br)(Br)Br'], ['sii4', 'Silicon tetraiodide', 'SiI4', 'I[Si](I)(I)I'],
  ['trichlorosilane', 'Trichlorosilane', 'SiHCl3', 'Cl[Si](Cl)Cl'], ['dichlorosilane', 'Dichlorosilane', 'SiH2Cl2', 'Cl[Si]Cl'],
  ['chlorosilane', 'Chlorosilane', 'SiH3Cl', '[Si]Cl'], ['silicic', 'Silicic acid', 'Si(OH)4', 'O[Si](O)(O)O'],
  ['methylsilane', 'Methylsilane', 'CH3SiH3', 'C[Si]'], ['tms', 'Tetramethylsilane', 'Si(CH3)4', 'C[Si](C)(C)C'],
  ['silanol', 'Silanol', 'SiH3OH', '[Si]O'], ['disiloxane', 'Disiloxane', '(SiH3)2O', '[Si]O[Si]'],
  ['tmcs', 'Chlorotrimethylsilane', '(CH3)3SiCl', 'C[Si](C)(C)Cl'], ['teos', 'Tetraethyl orthosilicate', 'Si(OC2H5)4', 'CCO[Si](OCC)(OCC)OCC'],
  ['silanone', 'Silanone', 'H2SiO', '[Si]=O'],
  // sulfur and selenium sharing 4 or 6 pairs, phosphorus and arsenic 5 (none with a hydrogen on that atom)
  ['so2', 'Sulfur dioxide', 'SO2', 'O=S=O'], ['so3', 'Sulfur trioxide', 'SO3', 'O=S(=O)=O'], ['sulfuric', 'Sulfuric acid', 'H2SO4', 'OS(=O)(=O)O'],
  ['sulfurous', 'Sulfurous acid', 'H2SO3', 'OS(O)=O'], ['sf4', 'Sulfur tetrafluoride', 'SF4', 'FS(F)(F)F'], ['sf6', 'Sulfur hexafluoride', 'SF6', 'FS(F)(F)(F)(F)F'],
  ['thionylchloride', 'Thionyl chloride', 'SOCl2', 'ClS(Cl)=O'], ['sulfurylchloride', 'Sulfuryl chloride', 'SO2Cl2', 'ClS(Cl)(=O)=O'],
  ['sulfurylfluoride', 'Sulfuryl fluoride', 'SO2F2', 'FS(F)(=O)=O'], ['scl4', 'Sulfur tetrachloride', 'SCl4', 'ClS(Cl)(Cl)Cl'],
  ['dmso', 'Dimethyl sulfoxide', '(CH3)2SO', 'CS(C)=O'], ['dmso2', 'Dimethyl sulfone', '(CH3)2SO2', 'CS(C)(=O)=O'],
  ['msa', 'Methanesulfonic acid', 'CH3SO3H', 'CS(=O)(=O)O'], ['sulfamic', 'Sulfamic acid', 'H3NSO3', 'NS(=O)(=O)O'], ['taurine', 'Taurine', 'C2H7NO3S', 'NCCS(=O)(=O)O'],
  ['sulfolane', 'Sulfolane', 'C4H8O2S', 'C1CCS(=O)(=O)C1'], ['chlorosulfonic', 'Chlorosulfonic acid', 'HSO3Cl', 'OS(=O)(=O)Cl'],
  ['fluorosulfonic', 'Fluorosulfonic acid', 'HSO3F', 'OS(=O)(=O)F'], ['thiosulfuric', 'Thiosulfuric acid', 'H2S2O3', 'OS(O)(=O)=S'],
  ['dimethylsulfate', 'Dimethyl sulfate', '(CH3O)2SO2', 'COS(=O)(=O)OC'], ['sulfanilamide', 'Sulfanilamide', 'C6H8N2O2S', 'NC1=CC=C(C=C1)S(N)(=O)=O'],
  ['pcl5', 'Phosphorus pentachloride', 'PCl5', 'ClP(Cl)(Cl)(Cl)Cl'], ['pf5', 'Phosphorus pentafluoride', 'PF5', 'FP(F)(F)(F)F'],
  ['pbr5', 'Phosphorus pentabromide', 'PBr5', 'BrP(Br)(Br)(Br)Br'], ['pocl3', 'Phosphoryl chloride', 'POCl3', 'ClP(Cl)(Cl)=O'],
  ['pof3', 'Phosphoryl fluoride', 'POF3', 'FP(F)(F)=O'], ['pscl3', 'Thiophosphoryl chloride', 'PSCl3', 'ClP(Cl)(Cl)=S'],
  ['phosphoric', 'Phosphoric acid', 'H3PO4', 'OP(O)(O)=O'], ['phosphorous', 'Phosphorous acid (P(OH)₃ form)', 'P(OH)3', 'OP(O)O'],
  ['tmp', 'Trimethyl phosphate', '(CH3O)3PO', 'COP(=O)(OC)OC'], ['pyrophosphoric', 'Pyrophosphoric acid', 'H4P2O7', 'OP(O)(=O)OP(O)(O)=O'],
  ['methylphosphonic', 'Methylphosphonic acid', 'CH3PO(OH)2', 'CP(O)(O)=O'], ['glyphosate', 'Glyphosate', 'C3H8NO5P', 'OC(=O)CNCP(O)(O)=O'],
  ['p4', 'White phosphorus', 'P4', 'P12P3P1P23'], ['s8', 'Sulfur (S₈ ring)', 'S8', 'S1SSSSSSS1'],
  ['h2se', 'Hydrogen selenide', 'H2Se', '[Se]'], ['seo2', 'Selenium dioxide', 'SeO2', 'O=[Se]=O'], ['seo3', 'Selenium trioxide', 'SeO3', 'O=[Se](=O)=O'],
  ['selenic', 'Selenic acid', 'H2SeO4', 'O[Se](=O)(=O)O'], ['selenous', 'Selenous acid', 'H2SeO3', 'O[Se](O)=O'], ['sef6', 'Selenium hexafluoride', 'SeF6', 'F[Se](F)(F)(F)(F)F'],
  ['sef4', 'Selenium tetrafluoride', 'SeF4', 'F[Se](F)(F)F'], ['secl2', 'Selenium dichloride', 'SeCl2', 'Cl[Se]Cl'], ['cse2', 'Carbon diselenide', 'CSe2', '[Se]=C=[Se]'],
  ['dimethylselenide', 'Dimethyl selenide', '(CH3)2Se', 'C[Se]C'],
  ['arsine', 'Arsine', 'AsH3', '[As]'], ['ascl3', 'Arsenic trichloride', 'AsCl3', 'Cl[As](Cl)Cl'], ['asf3', 'Arsenic trifluoride', 'AsF3', 'F[As](F)F'],
  ['asf5', 'Arsenic pentafluoride', 'AsF5', 'F[As](F)(F)(F)F'], ['arsenic', 'Arsenic acid', 'H3AsO4', 'O[As](O)(O)=O'], ['arsenous', 'Arsenous acid', 'As(OH)3', 'O[As](O)O'],
  ['trimethylarsine', 'Trimethylarsine', '(CH3)3As', 'C[As](C)C'],
  // more without carbon
  ['ozonelike', 'Hydrogen trioxide', 'H2O3', 'OOO'], ['triazene', 'Triazene', 'N3H3', 'N=NN'], ['nh2f', 'Fluoroamine', 'NH2F', 'NF'],
  ['nbr3', 'Nitrogen tribromide', 'NBr3', 'BrN(Br)Br'], ['ni3', 'Nitrogen triiodide', 'NI3', 'IN(I)I'], ['hono2like', 'Peroxynitrous acid', 'HOONO', 'OON=O'],
  ['nitrosamine', 'Nitrosamine', 'H2NNO', 'NN=O'], ['nocl', 'Nitrosyl chloride', 'NOCl', 'ClN=O'], ['nof', 'Nitrosyl fluoride', 'NOF', 'FN=O'],
  ['nobr', 'Nitrosyl bromide', 'NOBr', 'BrN=O'], ['sbr2', 'Sulfur dibromide', 'SBr2', 'BrSBr'],
  ['s2f2', 'Disulfur difluoride', 'S2F2', 'FSSF'], ['h2s3', 'Trisulfane', 'H2S3', 'SSS'], ['hosh', 'Sulfenic acid', 'HSOH', 'SO'],
  ['pcl2f', 'Phosphorus dichloride fluoride', 'PCl2F', 'FP(Cl)Cl'], ['ph2cl', 'Chlorophosphine', 'PH2Cl', 'PCl'], ['p2i4', 'Diphosphorus tetraiodide', 'P2I4', 'IP(I)P(I)I'],
  ['br2o', 'Dibromine monoxide', 'Br2O', 'BrOBr'], ['o2f2', 'Dioxygen difluoride', 'O2F2', 'FOOF'], ['cl2o2', 'Chlorine peroxide', 'Cl2O2', 'ClOOCl'],
  // more with carbon
  ['nitromethanelike', 'Methyl nitrite', 'CH3ONO', 'CON=O'], ['methylazide', 'Methyldiazene', 'CH3N=NH', 'CN=N'],
  ['oxamide', 'Oxamide', '(CONH2)2', 'NC(=O)C(N)=O'], ['acetylchloride', 'Acetyl chloride', 'CH3COCl', 'CC(Cl)=O'], ['acetylbromide', 'Acetyl bromide', 'CH3COBr', 'CC(Br)=O'],
  ['formylfluoride', 'Formyl fluoride', 'HCOF', 'FC=O'], ['chloroacetic', 'Chloroacetic acid', 'ClCH2COOH', 'OC(=O)CCl'], ['tca2', 'Trichloroacetic acid', 'CCl3COOH', 'OC(=O)C(Cl)(Cl)Cl'],
  ['tfa', 'Trifluoroacetic acid', 'CF3COOH', 'OC(=O)C(F)(F)F'], ['glyoxylicethyl', 'Ethyl glyoxylate', 'C4H6O3', 'CCOC(=O)C=O'], ['dimethylcarbonate', 'Dimethyl carbonate', '(CH3O)2CO', 'COC(=O)OC'],
  ['ethylenecarbonate', 'Ethylene carbonate', 'C3H4O3', 'O=C1OCCO1'], ['propiolic', 'Propiolic acid', 'HC2COOH', 'C#CC(=O)O'], ['maleicanhydride', 'Maleic anhydride', 'C4H2O3', 'O=C1OC(=O)C=C1'],
  ['acetylene_dicarb', 'Acetylenedicarboxylic acid', 'C4H2O4', 'OC(=O)C#CC(=O)O'], ['crotonic', 'Crotonic acid', 'C4H6O2', 'CC=CC(=O)O'], ['mpacid', '2-Methylpropenoic acid', 'C4H6O2', 'C=C(C)C(=O)O'],
  ['mmpenoate', 'Methyl 2-methylpropenoate', 'C5H8O2', 'COC(=O)C(C)=C'], ['sorbic', 'Sorbic acid', 'C6H8O2', 'CC=CC=CC(=O)O'], ['levulinic', 'Levulinic acid', 'C5H8O3', 'CC(=O)CCC(=O)O'],
  ['gammabutyrolactone', 'gamma-Butyrolactone', 'C4H6O2', 'O=C1CCCO1'], ['caprolactam', 'Caprolactam', 'C6H11NO', 'O=C1CCCCCN1'], ['pyrrolidone', '2-Pyrrolidone', 'C4H7NO', 'O=C1CCCN1'],
  ['cyclohexanone', 'Cyclohexanone', 'C6H10O', 'O=C1CCCCC1'], ['cyclopentanone', 'Cyclopentanone', 'C5H8O', 'O=C1CCCC1'], ['cyclohexanol', 'Cyclohexanol', 'C6H11OH', 'OC1CCCCC1'],
  ['cyclohexylamine', 'Cyclohexylamine', 'C6H11NH2', 'NC1CCCCC1'], ['chlorocyclohexane', 'Chlorocyclohexane', 'C6H11Cl', 'ClC1CCCCC1'], ['cyclopentadiene', 'Cyclopentadiene', 'C5H6', 'C1=CC=CC1'],
  ['isopropylbenzene', 'Isopropylbenzene', 'C9H12', 'CC(C)C1=CC=CC=C1'], ['mesitylene', 'Mesitylene', 'C9H12', 'CC1=CC(C)=CC(C)=C1'], ['nitrobenzenelike', 'Nitrosobenzene', 'C6H5NO', 'O=NC1=CC=CC=C1'],
  ['phenylhydrazine', 'Phenylhydrazine', 'C6H5NHNH2', 'NNC1=CC=CC=C1'], ['thiophenol', 'Thiophenol', 'C6H5SH', 'SC1=CC=CC=C1'], ['benzylamine', 'Benzylamine', 'C6H5CH2NH2', 'NCC1=CC=CC=C1'],
  ['phenylaceticacid', 'Phenylacetic acid', 'C8H8O2', 'OC(=O)CC1=CC=CC=C1'], ['cinnamic', 'Cinnamic acid', 'C9H8O2', 'OC(=O)C=CC1=CC=CC=C1'], ['benzophenone', 'Benzophenone', 'C13H10O', 'O=C(C1=CC=CC=C1)C1=CC=CC=C1'],
  ['diphenylether', 'Diphenyl ether', '(C6H5)2O', 'O(C1=CC=CC=C1)C1=CC=CC=C1'], ['ethylbenzoate', 'Ethyl benzoate', 'C9H10O2', 'CCOC(=O)C1=CC=CC=C1'], ['methylbenzoate', 'Methyl benzoate', 'C8H8O2', 'COC(=O)C1=CC=CC=C1'],
  ['phthalic', 'Phthalic acid', 'C8H6O4', 'OC(=O)C1=CC=CC=C1C(=O)O'], ['anthracene', 'Anthracene', 'C14H10', 'C1=CC=C2C=C3C=CC=CC3=CC2=C1'], ['quinoline', 'Quinoline', 'C9H7N', 'C1=CC=C2N=CC=CC2=C1'],
  ['purine', 'Purine', 'C5H4N4', 'C1=NC=C2NC=NC2=N1'], ['eugenol', 'Eugenol', 'C10H12O2', 'COC1=CC(CC=C)=CC=C1O'], ['thymol', 'Thymol', 'C10H14O', 'CC1=CC(O)=C(C=C1)C(C)C'],
  ['capsaicinlike', 'Guaiacol', 'C7H8O2', 'COC1=CC=CC=C1O'], ['adrenaline', 'Adrenaline', 'C9H13NO3', 'CNCC(O)C1=CC=C(O)C(O)=C1'], ['melatonin', 'Melatonin', 'C13H16N2O2', 'CC(=O)NCCC1=CNC2=C1C=C(OC)C=C2'],
  ['benzocaine', 'Benzocaine', 'C9H11NO2', 'CCOC(=O)C1=CC=C(N)C=C1'], ['saccharinlike', 'Phenyl acetate', 'C8H8O2', 'CC(=O)OC1=CC=CC=C1'], ['coumarin', 'Coumarin', 'C9H6O2', 'O=C1C=CC2=CC=CC=C2O1'],
  ['citral', 'Citral', 'C10H16O', 'CC(C)=CCCC(C)=CC=O'], ['geraniol', 'Geraniol', 'C10H18O', 'CC(C)=CCCC(C)=CCO'], ['carvone', 'Carvone', 'C10H14O', 'CC1=CCC(CC1=O)C(C)=C'],
  ['camphorlike', 'Linalool', 'C10H18O', 'CC(C)=CCCC(C)(O)C=C'], ['myrcene', 'Myrcene', 'C10H16', 'CC(C)=CCCC(=C)C=C'], ['ethylvanillin', 'Ethyl vanillin', 'C9H10O3', 'CCOC1=CC(C=O)=CC=C1O'],
  ['urethane', 'Ethyl carbamate', 'C3H7NO2', 'CCOC(N)=O'], ['guanidine', 'Guanidine', 'CH5N3', 'NC(N)=N'], ['biuret', 'Biuret', 'C2H5N3O2', 'NC(=O)NC(N)=O'],
  ['creatine', 'Creatine', 'C4H9N3O2', 'CN(CC(=O)O)C(N)=N'], ['cyanuric', 'Cyanuric acid', 'C3H3N3O3', 'OC1=NC(O)=NC(O)=N1'], ['melamine', 'Melamine', 'C3H6N6', 'NC1=NC(N)=NC(N)=N1'],
  ['ethyleneoxidelike', 'Acetaldoxime', 'C2H5NO', 'CC=NO'], ['formaldoxime', 'Formaldoxime', 'CH3NO', 'C=NO'], ['glycolaldehyde', 'Glycolaldehyde', 'C2H4O2', 'OCC=O'],
  ['erythritol', 'Erythritol', 'C4H10O4', 'OCC(O)C(O)CO'], ['xylitol', 'Xylitol', 'C5H12O5', 'OCC(O)C(O)C(O)CO'], ['sorbitol', 'Sorbitol', 'C6H14O6', 'OCC(O)C(O)C(O)C(O)CO'],
  ['malic', 'Malic acid', 'C4H6O5', 'OC(CC(=O)O)C(=O)O'], ['ascorbiclike', 'Oxaloacetic acid', 'C4H4O5', 'OC(=O)CC(=O)C(=O)O'], ['ketoglutaric', 'alpha-Ketoglutaric acid', 'C5H6O5', 'OC(=O)CCC(=O)C(=O)O'],
  ['acetoacetic', 'Acetoacetic acid', 'C4H6O3', 'CC(=O)CC(=O)O'], ['butyricethyl', 'Butyramide', 'C4H9NO', 'CCCC(N)=O'], ['putrescinelike', 'Spermidine', 'C7H19N3', 'NCCCCNCCCN'],
];

/**
 * The name families, worked out from the naming rules so every member of a family is there: a straight chain of
 * 1 to 10 carbons takes the stem (the start of methane, ethane, propane ...) and the family its ending (-ane, -ene, -yne, -ol, -al, -one,
 * -oic acid ...). A generated molecule that is already in NAMES keeps the name there (its common name: acetic acid, not
 * ethanoic acid); LIBRARY drops the copy.
 */
/** The straight-chain alkanes' names, 1 to 10 carbons: each one's stem is the name without -ane. */
export const ALKANES = ['methane', 'ethane', 'propane', 'butane', 'pentane', 'hexane', 'heptane', 'octane', 'nonane', 'decane'];
export const STEMS = ALKANES.map(w => w.slice(0, -3));
const cap = w => w[0].toUpperCase() + w.slice(1);
const chain = n => 'C'.repeat(n);
const alkyl = n => (n === 1 ? 'CH3' : `C${n}H${2 * n + 1}`);
const ALKYL = ['methyl', 'ethyl', 'propyl', 'butyl', 'pentyl', 'hexyl'];
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const HALO = [['F', 'fluoro'], ['Cl', 'chloro'], ['Br', 'bromo'], ['I', 'iodo']];
function generated() {
  const out = [], add = (key, name, shown, line) => out.push([key, name, shown, line]);
  const st = n => STEMS[n - 1], loc = (n, k, name) => (n <= 2 ? cap(name) : `${k}-${cap(name)}`);
  for (const n of range(1, 10)) add(`alkane${n}`, cap(st(n) + 'ane'), n === 1 ? 'CH4' : `C${n}H${2 * n + 2}`, chain(n));
  for (const n of range(2, 10)) add(`alkene1_${n}`, n <= 3 ? cap(st(n) + 'ene') : `1-${cap(st(n))}ene`, `C${n}H${2 * n}`, 'C=C' + chain(n - 2));
  for (const n of range(4, 8)) add(`alkene2_${n}`, `2-${cap(st(n))}ene`, `C${n}H${2 * n}`, 'CC=C' + chain(n - 3));
  for (const n of range(6, 8)) add(`alkene3_${n}`, `3-${cap(st(n))}ene`, `C${n}H${2 * n}`, 'CCC=C' + chain(n - 4));
  for (const n of range(2, 10)) add(`alkyne1_${n}`, n <= 3 ? cap(st(n) + 'yne') : `1-${cap(st(n))}yne`, `C${n}H${2 * n - 2}`, 'C#C' + chain(n - 2));
  for (const n of range(4, 8)) add(`alkyne2_${n}`, `2-${cap(st(n))}yne`, `C${n}H${2 * n - 2}`, 'CC#C' + chain(n - 3));
  for (const n of range(1, 10)) add(`alcohol1_${n}`, loc(n, 1, st(n) + 'anol'), alkyl(n) + 'OH', chain(n) + 'O');
  for (const n of range(3, 8)) add(`alcohol2_${n}`, `2-${cap(st(n))}anol`, alkyl(n) + 'OH', 'CC(O)' + chain(n - 2));
  for (const n of range(5, 8)) add(`alcohol3_${n}`, `3-${cap(st(n))}anol`, alkyl(n) + 'OH', 'CCC(O)' + chain(n - 3));
  for (const n of range(1, 10)) add(`aldehyde${n}`, cap(st(n) + 'ane').slice(0, -1) + 'al', n === 1 ? 'HCHO' : alkyl(n - 1) + 'CHO', chain(n - 1) + 'C=O');
  for (const n of range(3, 10)) add(`ketone2_${n}`, n === 3 ? 'Propanone' : `2-${cap(st(n))}anone`, `C${n}H${2 * n}O`, 'CC(=O)' + chain(n - 2));
  for (const n of range(5, 9)) add(`ketone3_${n}`, `3-${cap(st(n))}anone`, `C${n}H${2 * n}O`, 'CCC(=O)' + chain(n - 3));
  for (const n of range(1, 10)) add(`acid${n}`, cap(st(n) + 'anoic acid'), n === 1 ? 'HCOOH' : alkyl(n - 1) + 'COOH', chain(n - 1) + 'C(=O)O');
  for (const n of range(1, 10)) add(`amine${n}`, cap(st(n) + (n <= 6 ? 'ylamine' : 'anamine')).replace(/anamine$/, 'an-1-amine'), alkyl(n) + 'NH2', chain(n) + 'N');
  for (const [x, w] of HALO) {
    for (const n of range(1, 8)) add(`halo${x}1_${n}`, loc(n, 1, w + st(n) + 'ane'), alkyl(n) + x, chain(n) + x);
    for (const n of range(3, 6)) add(`halo${x}2_${n}`, `2-${cap(w + st(n))}ane`, alkyl(n) + x, `CC(${x})` + chain(n - 2));
  }
  for (const n of range(1, 8)) add(`thiol${n}`, loc(n, 1, st(n) + 'anethiol'), alkyl(n) + 'SH', chain(n) + 'S');
  for (const n of range(2, 10)) add(`nitrile${n}`, cap(st(n) + 'anenitrile'), alkyl(n - 1) + 'CN', chain(n - 1) + 'C#N');
  for (const n of range(1, 8)) add(`amide${n}`, cap(st(n) + 'anamide'), n === 1 ? 'HCONH2' : alkyl(n - 1) + 'CONH2', chain(n - 1) + 'C(N)=O');
  for (const a of range(1, 6)) for (const r of range(1, 4))
    add(`ester${a}_${r}`, `${cap(ALKYL[r - 1])} ${st(a)}anoate`, (a === 1 ? 'HCOO' : alkyl(a - 1) + 'COO') + alkyl(r), chain(a - 1) + 'C(=O)O' + chain(r));
  for (const r1 of range(1, 4)) for (const r2 of range(r1, 4)) {
    const name = r1 === r2 ? `Di${ALKYL[r1 - 1]} ether` : cap(STEMS[r1 - 1] + 'oxy' + STEMS[r2 - 1] + 'ane');
    add(`ether${r1}_${r2}`, name, r1 === r2 ? `(${alkyl(r1)})2O` : alkyl(r1) + 'O' + alkyl(r2), chain(r1) + 'O' + chain(r2));
  }
  for (const n of range(3, 10)) add(`cyclo${n}`, cap('cyclo' + st(n) + 'ane'), `C${n}H${2 * n}`, 'C1' + chain(n - 1) + '1');
  for (const n of range(2, 6)) add(`diol${n}`, `1,${n}-${cap(st(n))}anediol`, `C${n}H${2 * n}(OH)2`, 'O' + chain(n) + 'O');
  ['Oxalic acid', 'Malonic acid', 'Succinic acid', 'Glutaric acid', 'Adipic acid', 'Pimelic acid', 'Suberic acid'].forEach((name, i) => {
    const n = i + 2;
    add(`diacid${n}`, name, `C${n}H${2 * n - 2}O4`, 'OC(=O)' + chain(n - 2) + 'C(=O)O');
  });
  for (const n of range(2, 6)) add(`diamine${n}`, `1,${n}-Diamino${st(n)}ane`, `C${n}H${2 * n}(NH2)2`, 'N' + chain(n) + 'N');
  for (const n of range(1, 4)) add(`alkylbenzene${n}`, n === 1 ? 'Toluene' : cap(ALKYL[n - 1] + 'benzene'), `C${n + 6}H${2 * n + 6}`, chain(n) + 'C1=CC=CC=C1');
  return out;
}

/** A fresh, empty build: atoms [{ id, el, x, y }] and bonds [{ a, b, order }] (a, b: atom ids; order 1-3). */
export function newBuild() { return { atoms: [], bonds: [], next: 1 }; }

export function addAtom(build, el, x = 0, y = 0) {
  if (!ELEMENTS[el]) throw new Error(`unknown element ${el}`);
  const atom = { id: build.next++, el, x, y };
  build.atoms.push(atom);
  return atom;
}

export function removeAtom(build, id) {
  build.atoms = build.atoms.filter(a => a.id !== id);
  build.bonds = build.bonds.filter(b => b.a !== id && b.b !== id);
}

/** How many bonds an atom already makes (a double bond counts 2). */
export function bondsUsed(build, id) {
  return build.bonds.reduce((n, b) => n + (b.a === id || b.b === id ? b.order : 0), 0);
}
const elOf = (build, id) => { const a = build.atoms.find(x => x.id === id); return a ? a.el : null; };
const hasH = (build, id) => build.bonds.some(b => (b.a === id && elOf(build, b.b) === 'H') || (b.b === id && elOf(build, b.a) === 'H'));
/**
 * The numbers of bonds this atom may finish with: its valence, and for sulfur, phosphorus and their family the larger
 * ones too, unless a hydrogen is on it (H2S stays at two: SH4 and PH5 are not real molecules).
 */
export function allowed(build, id) {
  const e = ELEMENTS[elOf(build, id)];
  if (!e) return [0];
  return e.more && !hasH(build, id) ? [e.valence, ...e.more] : [e.valence];
}
/** How many more bonds it needs to be finished: up to the next number it may finish with (0 when finished). */
export function freeBonds(build, id) {
  if (!build.atoms.some(x => x.id === id)) return 0;
  const used = bondsUsed(build, id), next = allowed(build, id).find(v => v >= used);
  return next == null ? 0 : next - used;
}
/** How many more bonds it can take at all (sulfur in H2SO4's way: up to 6). */
export function room(build, id) {
  if (!build.atoms.some(x => x.id === id)) return 0;
  return Math.max(...allowed(build, id)) - bondsUsed(build, id);
}
export const bondBetween = (build, a, b) => build.bonds.find(x => (x.a === a && x.b === b) || (x.a === b && x.b === a)) || null;
/** Could a and b be joined by a new single bond? (Each has room, and a hydrogen doesn't land on an atom already past
 *  its plain valence.) */
export function canBond(build, a, b) {
  if (a === b || bondBetween(build, a, b) || room(build, a) < 1 || room(build, b) < 1) return false;
  build.bonds.push({ a, b, order: 1 });
  const ok = room(build, a) >= 0 && room(build, b) >= 0;
  build.bonds.pop();
  return ok;
}

/** Joins two atoms with a single bond, if both have a bond free and they are not joined yet. -> the bond or null. */
export function bond(build, a, b) {
  if (!canBond(build, a, b)) return null;
  const x = { a, b, order: 1 };
  build.bonds.push(x);
  return x;
}

/**
 * A tap on a bond: single, then double, then triple where both atoms have the room, then back to single. -> the new
 * order (the same one when nothing else fits).
 */
export function cycleBond(build, a, b) {
  const x = bondBetween(build, a, b);
  if (!x) return 0;
  const space = Math.min(room(build, a), room(build, b));
  if (x.order < 3 && space >= 1) x.order += 1;
  else x.order = 1;
  return x.order;
}

export function unbond(build, a, b) { build.bonds = build.bonds.filter(x => x !== bondBetween(build, a, b)); }

/** The groups of atoms joined by bonds: [[ids]], biggest first. */
export function pieces(build) {
  const seen = new Set(), out = [];
  for (const a of build.atoms) {
    if (seen.has(a.id)) continue;
    const group = [], stack = [a.id];
    seen.add(a.id);
    while (stack.length) {
      const id = stack.pop(); group.push(id);
      for (const b of build.bonds) {
        const o = b.a === id ? b.b : b.b === id ? b.a : null;
        if (o != null && !seen.has(o)) { seen.add(o); stack.push(o); }
      }
    }
    out.push(group);
  }
  return out.sort((p, q) => q.length - p.length);
}

/**
 * The formula of some atoms, written the way chemists sort it (Hill order): carbon first, then hydrogen, then the rest
 * A to Z; with no carbon, everything A to Z. A count of 1 is left out. -> 'C2H6O'
 */
export function formulaOf(build, ids) {
  const count = {};
  for (const a of build.atoms) if (!ids || ids.includes(a.id)) count[a.el] = (count[a.el] || 0) + 1;
  const els = Object.keys(count);
  const order = els.includes('C') ? ['C', ...(els.includes('H') ? ['H'] : []), ...els.filter(e => e !== 'C' && e !== 'H').sort()] : els.sort();
  return order.map(e => e + (count[e] > 1 ? count[e] : '')).join('');
}
/** The formula's parts, for drawing subscripts: [['C', 2], ['H', 6], ['O', 1]]. A bracket's count multiplies it. */
export function formulaParts(f) {
  const out = [];
  const re = /\(([^)]*)\)(\d*)|([A-Z][a-z]?)(\d*)/g;
  for (const m of String(f).matchAll(re)) {
    if (m[3]) out.push([m[3], m[4] ? +m[4] : 1]);
    else { const k = m[2] ? +m[2] : 1; for (const [e, n] of formulaParts(m[1])) out.push([e, n * k]); }
  }
  return out;
}

// A short, steady hash of a line of text (FNV-1a), for the signature's labels.
function hash(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
}

/**
 * Which molecule a set of atoms is, as one line that doesn't depend on the order the atoms were added. Each atom starts
 * labelled by its element; then, as many times as there are atoms, it takes a new label from its own and its
 * neighbours' (with the bond order), so each label comes to describe the atom's whole surroundings. The signature is
 * the sorted list of the final labels. Two builds with the same signature are the same molecule for this workshop (true
 * for every pair in LIBRARY: tests check it, isomers such as 2- and 3-methylpentane included).
 */
export function signatureOf(build, ids) {
  const set = new Set(ids || build.atoms.map(a => a.id));
  const atoms = build.atoms.filter(a => set.has(a.id));
  const near = new Map(atoms.map(a => [a.id, []]));
  for (const b of build.bonds) if (set.has(b.a) && set.has(b.b)) { near.get(b.a).push([b.b, b.order]); near.get(b.b).push([b.a, b.order]); }
  let label = new Map(atoms.map(a => [a.id, a.el]));
  for (let round = 0; round < atoms.length; round++) {
    const next = new Map();
    for (const a of atoms) next.set(a.id, hash(`${label.get(a.id)}(${near.get(a.id).map(([o, k]) => `${k}${label.get(o)}`).sort().join(',')})`));
    label = next;
  }
  return atoms.map(a => label.get(a.id)).sort().join('.');
}

/** Is every atom in these ids using all its bonds (a finished molecule)? */
export const complete = (build, ids) => ids.length > 1 && ids.every(id => freeBonds(build, id) === 0);

/** The molecule these atoms make: the LIBRARY entry, or null (unfinished, or one the workshop doesn't know). */
export function identify(build, ids) {
  if (!complete(build, ids)) return null;
  const f = formulaOf(build, ids), s = signatureOf(build, ids);
  return LIBRARY.find(m => m.formula === f && m.sig === s) || null;
}

/** Every finished molecule on the bench: [{ ids, mol (or null when unknown), formula }]. */
export function finished(build) {
  return pieces(build).filter(p => complete(build, p)).map(ids => ({ ids, mol: identify(build, ids), formula: formulaOf(build, ids) }));
}

/**
 * Reads the line notation in NAMES into a build (see there). Throws on anything it doesn't know or on an atom with
 * more bonds than its valence, so a typing slip in the list fails the tests at once.
 */
export function parseLine(line) {
  const b = newBuild();
  const stack = [], rings = {};
  let prev = null, order = 1, i = 0;
  const link = (x, y, o) => {
    b.bonds.push({ a: x, b: y, order: o });
    if (room(b, x) < 0 || room(b, y) < 0) throw new Error(`${line}: too many bonds at ${i}`);
  };
  while (i < line.length) {
    const ch = line[i];
    if (ch === '(') { stack.push(prev); i++; continue; }
    if (ch === ')') { prev = stack.pop(); i++; continue; }
    if (ch === '=' || ch === '#' || ch === '-') { order = ch === '=' ? 2 : ch === '#' ? 3 : 1; i++; continue; }
    if (/\d/.test(ch)) {
      if (rings[ch]) { link(rings[ch].id, prev, Math.max(order, rings[ch].order)); delete rings[ch]; }
      else rings[ch] = { id: prev, order };
      order = 1; i++; continue;
    }
    let el;
    if (ch === '[') {
      const j = line.indexOf(']', i), sym = line.slice(i + 1, j);
      if (j < 0 || !ELEMENTS[sym]) throw new Error(`${line}: what is "${line.slice(i, j + 1)}"?`);
      el = sym; i = j + 1;
    }
    else if (ELEMENTS[line.slice(i, i + 2)] && /[a-z]/.test(line[i + 1] || '')) { el = line.slice(i, i + 2); i += 2; }
    else if (ELEMENTS[ch]) { el = ch; i++; }
    else throw new Error(`${line}: what is "${ch}"?`);
    const a = addAtom(b, el);
    a.explicit = true;
    if (prev != null) link(prev, a.id, order);
    prev = a.id; order = 1;
  }
  if (Object.keys(rings).length) throw new Error(`${line}: a ring left open`);
  for (const a of b.atoms.filter(x => x.explicit)) {
    if (a.el === 'H') continue;
    for (let n = freeBonds(b, a.id); n > 0; n--) b.bonds.push({ a: a.id, b: addAtom(b, 'H').id, order: 1 });
    if (freeBonds(b, a.id) !== 0 || room(b, a.id) < 0) throw new Error(`${line}: ${a.el} can't be finished with hydrogens`);
  }
  for (const a of b.atoms) delete a.explicit;
  return b;
}

/** The line notation for each LIBRARY key (filled in as LIBRARY is made). */
export const RECIPES = {};

/** A ready-made build of a LIBRARY molecule (the guide's examples, the tests). key: LIBRARY key. */
export function buildOf(key) {
  if (!RECIPES[key]) throw new Error(`no molecule ${key}`);
  return parseLine(RECIPES[key]);
}

/**
 * Every molecule the workshop knows: { key, name, shown, formula (Hill order), sig, size (atoms), family, carbons,
 * straight (a straight chain of carbons with no ring: its name follows the stems) }. A generated molecule that is
 * already in NAMES is left out (DUPLICATES lists them, for the tests).
 */
export const DUPLICATES = [];
export const LIBRARY = (() => {
  const out = [], seen = new Map();
  const put = ([key, name, shown, line], gen) => {
    const b = parseLine(line), formula = formulaOf(b), sig = signatureOf(b), id = formula + '|' + sig;
    if (seen.has(id)) { if (gen) { DUPLICATES.push([key, seen.get(id)]); return; } throw new Error(`${key} is ${seen.get(id)} again`); }
    seen.set(id, key);
    RECIPES[key] = line;
    const f = familyOf(b);
    out.push({ key, name, shown, formula, sig, size: b.atoms.length, family: f.family, carbons: f.carbons, straight: f.straight });
  };
  for (const n of NAMES) put(n, false);
  for (const n of generated()) put(n, true);
  return out;
})();

/**
 * The family a molecule belongs to, from how its atoms are joined (the name patterns: -ane, -ene, -ol ...). With carbon
 * joined to something other than oxygen or sulfur it is organic, and takes the first family it fits in FAMILIES' order
 * (an amino acid before an acid, an acid before an alcohol); without, it is an element, a hydride (hydrogen and one
 * other element), an oxide, a halide, an acid (an O-H) or "other". -> { family, carbons, straight }
 */
export const FAMILIES = ['alkane', 'cycloalkane', 'alkene', 'alkyne', 'aromatic', 'alcohol', 'thiol', 'ether', 'aldehyde', 'ketone', 'acid', 'ester',
  'amine', 'amide', 'nitrile', 'halide', 'aminoacid', 'element', 'hydride', 'oxide', 'halideX', 'oxyacid', 'other'];
export function familyOf(build, ids) {
  const HALOGEN = new Set(['F', 'Cl', 'Br', 'I']);
  const set = new Set(ids || build.atoms.map(a => a.id));
  const atoms = build.atoms.filter(a => set.has(a.id)), el = id => atoms.find(a => a.id === id).el;
  const bonds = build.bonds.filter(b => set.has(b.a) && set.has(b.b));
  const nb = id => bonds.filter(b => b.a === id || b.b === id).map(b => ({ id: b.a === id ? b.b : b.a, order: b.order, el: el(b.a === id ? b.b : b.a) }));
  const carbons = atoms.filter(a => a.el === 'C');
  const els = new Set(atoms.map(a => a.el));
  // a straight chain: every carbon joined to at most two carbons, no ring among them
  const cc = bonds.filter(b => el(b.a) === 'C' && el(b.b) === 'C');
  const straight = carbons.length > 0 && carbons.every(c => nb(c.id).filter(n => n.el === 'C').length <= 2) && cc.length === carbons.length - 1 && carbons.length === new Set(cc.flatMap(b => [b.a, b.b])).size + (carbons.length === 1 ? 1 : 0);
  const organic = carbons.some(c => nb(c.id).some(n => n.el !== 'O' && n.el !== 'S'));
  const r = family => ({ family, carbons: carbons.length, straight: straight && organic });
  if (!organic) {
    if (els.size === 1) return r('element');
    const has = e => els.has(e);
    if (has('O') && has('H') && atoms.some(a => a.el === 'O' && nb(a.id).some(n => n.el === 'H')) && els.size >= 3) return r('oxyacid');
    if (has('H') && els.size === 2) return r('hydride');
    if (has('O') && els.size === 2) return r('oxide');
    if ([...els].some(e => HALOGEN.has(e)) && els.size === 2) return r('halideX');
    return r('other');
  }
  const C = id => el(id) === 'C';
  const carbonyl = c => nb(c).find(n => n.el === 'O' && n.order === 2);
  const oh = o => nb(o).some(n => n.el === 'H');
  let fam = new Set();
  for (const c of carbons) {
    const n = nb(c.id);
    if (carbonyl(c.id)) {
      const others = n.filter(x => !(x.el === 'O' && x.order === 2));
      const singleO = others.find(x => x.el === 'O');
      if (singleO && oh(singleO.id)) {
        fam.add('acid');
        // an amino acid: a nitrogen on the carbon next to the acid's carbon
        if (others.some(x => x.el === 'C' && nb(x.id).some(y => y.el === 'N' && nb(y.id).every(z => z.order === 1)))) fam.add('aminoacid');
      } else if (singleO) fam.add('ester');
      else if (others.some(x => x.el === 'N')) fam.add('amide');
      else if (others.some(x => x.el === 'H')) fam.add('aldehyde');
      else if (others.filter(x => x.el === 'C').length === 2) fam.add('ketone');
    }
    for (const x of n) {
      if (x.el === 'N' && x.order === 3) fam.add('nitrile');
      if (x.el === 'O' && x.order === 1 && !carbonyl(c.id)) { if (oh(x.id)) fam.add('alcohol'); else if (nb(x.id).every(y => y.el === 'C' && !carbonyl(y.id))) fam.add('ether'); }
      if (x.el === 'S' && x.order === 1 && nb(x.id).some(y => y.el === 'H')) fam.add('thiol');
      if (x.el === 'N' && x.order === 1 && nb(x.id).every(y => y.order === 1 && (y.el === 'H' || (y.el === 'C' && !carbonyl(y.id))))) fam.add('amine');
      if (HALOGEN.has(x.el)) fam.add('halide');
      if (x.el === 'C' && x.order === 2) fam.add('alkene');
      if (x.el === 'C' && x.order === 3) fam.add('alkyne');
    }
  }
  // a benzene-like ring: six carbons in a ring, each with a double bond in it
  const ring6 = carbons.some(c => {
    const walk = (at, prev, path) => {
      if (path.length === 6) return nb(at).some(x => x.id === c.id) && path.every(p => nb(p).some(x => x.order === 2 && path.includes(x.id)));
      return nb(at).filter(x => x.el === 'C' && x.id !== prev && !path.includes(x.id)).some(x => walk(x.id, at, [...path, x.id]));
    };
    return walk(c.id, null, [c.id]);
  });
  if (ring6) fam.add('aromatic');
  const ring = bonds.length >= atoms.length;
  const order = ['aminoacid', 'acid', 'ester', 'amide', 'aldehyde', 'ketone', 'nitrile', 'aromatic', 'alcohol', 'thiol', 'amine', 'ether', 'halide', 'alkyne', 'alkene'];
  const f = order.find(x => fam.has(x));
  if (f) return r(f);
  if ([...els].every(e => e === 'C' || e === 'H')) return r(ring ? 'cycloalkane' : 'alkane');
  return r('other');
}

/**
 * Reads a formula a student typed (H2O, C2H5OH, CH3COOH, (CH3)2O; subscript digits too) into atom counts
 * { H: 2, O: 1 }, or null when it isn't one (an unknown symbol, a stray character). Case matters: Co is not CO.
 */
export function readFormula(text) {
  const s = String(text || '').replace(/\s+/g, '').replace(/[₀-₉]/g, d => String(d.charCodeAt(0) - 0x2080));
  if (!s || !/^[A-Za-z0-9()]+$/.test(s)) return null;
  let depth = 0;
  for (const ch of s) { if (ch === '(') depth++; if (ch === ')' && --depth < 0) return null; }
  if (depth) return null;
  const parts = formulaParts(s);
  const rebuilt = s.replace(/\(([^()]*)\)\d*/g, '$1').replace(/\d/g, '');
  const syms = rebuilt.match(/[A-Z][a-z]?/g) || [];
  if (syms.join('') !== rebuilt || syms.some(e => !ELEMENTS[e]) || !parts.length) return null;
  if (/^\d|\(\d|\(\)|(^|\D)0/.test(s)) return null;   // a number first or after "(", an empty bracket, a count of 0
  const count = {};
  for (const [e, n] of parts) { if (!(n > 0)) return null; count[e] = (count[e] || 0) + n; }
  return count;
}
/** The atom counts of a LIBRARY molecule's formula. */
export const countsOf = f => { const c = {}; for (const [e, n] of formulaParts(f)) c[e] = (c[e] || 0) + n; return c; };
export const sameCounts = (a, b) => !!a && !!b && Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(e => a[e] === b[e]);

/** A small steady random number maker (mulberry32), so a kit or a question made from a number is the same each time. */
export function rng(seed) {
  let t = seed >>> 0;
  return () => { t = (t + 0x6D2B79F5) >>> 0; let x = Math.imul(t ^ (t >>> 15), 1 | t); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
}
/**
 * A fresh kit for a screen after its fixed ones: 'one' (three boxes of one molecule each, small molecules) or 'many'
 * (two boxes wanting 2 or 3 of a very small molecule); the same seed gives the same kit. The jars hold exactly the
 * atoms the boxes need, and a spare hydrogen. -> { atoms: { H: 5, ... }, boxes: [[key, need]] }
 */
const KIT_POOL = {
  one: ['water', 'ammonia', 'methane', 'co2', 'hcl', 'hf', 'h2s', 'oxygen', 'nitrogen', 'hydrogen', 'chlorine', 'methanol', 'ethane', 'ethene', 'ethyne', 'hcn', 'formaldehyde',
    'peroxide', 'chloromethane', 'phosphine', 'ethanol', 'ether', 'acetic', 'formic', 'propane', 'cyclopropane', 'hydrazine', 'methylamine', 'borane', 'silane', 'bf3', 'so2', 'dcm', 'urea'],
  many: ['water', 'hydrogen', 'oxygen', 'nitrogen', 'chlorine', 'hcl', 'hf', 'ammonia', 'methane', 'co2', 'h2s', 'hbr', 'fluorine'],
};
export function makeKit(mode, seed) {
  const R = rng(seed * 7919 + (mode === 'many' ? 13 : 1)), pool = KIT_POOL[mode].slice(), boxes = [];
  const n = mode === 'many' ? 2 : 3;
  while (boxes.length < n) {
    const key = pool.splice(Math.floor(R() * pool.length), 1)[0];
    boxes.push([key, mode === 'many' ? 2 + Math.floor(R() * 2) : 1]);
  }
  const atoms = {};
  for (const [key, need] of boxes) for (const [e, k] of Object.entries(countsOf(LIBRARY.find(m => m.key === key).formula))) atoms[e] = (atoms[e] || 0) + k * need;
  atoms.H = (atoms.H || 0) + 1;
  return { atoms, boxes };
}

/** Lone pairs an atom keeps (for the shape): its outer electrons minus those it shares, in pairs. */
export function lonePairs(build, id) {
  const a = build.atoms.find(x => x.id === id);
  return Math.max(0, Math.floor((ELEMENTS[a.el].outer - bondsUsed(build, id) - freeBonds(build, id)) / 2));
}
/** An atom's outer electrons for a Lewis drawing: lone pairs (dot pairs) and single electrons (its open bonds). */
export function lewis(build, id) {
  return { pairs: lonePairs(build, id), single: freeBonds(build, id) };
}

// Ideal directions around an atom by how many things surround it (bonded atoms plus lone pairs) and how many of those
// are lone pairs, as unit vectors; the bonded atoms take the first ones. The angles are the measured ones: water bent at
// 104.5 degrees, ammonia a pyramid at 107, methane 109.5, a flat 120, a straight 180.
const unit = v => { const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; };
function pyramid(angle, n) {
  // n bonds around the -z axis, each pair angle apart (n = 3), lone pair up +z
  const c = Math.cos((angle * Math.PI) / 180), k = Math.cos((2 * Math.PI) / n);
  const a = Math.acos(Math.sqrt((c - k) / (1 - k)));
  return Array.from({ length: n }, (_, i) => [Math.sin(a) * Math.cos((2 * Math.PI * i) / n), Math.sin(a) * Math.sin((2 * Math.PI * i) / n), -Math.cos(a)]);
}
export function directions(total, lone) {
  if (total <= 1) return [[1, 0, 0]];
  if (total >= 6) {
    // an octahedron: the bonds first in a square (90 degrees apart), lone pairs last, opposite each other
    const oct = [[1, 0, 0], [0, 1, 0], [-1, 0, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    return oct;
  }
  if (total === 5) {
    // a triangle round the middle (120 degrees) and two straight up and down: lone pairs take the middle first
    const eq = [[1, 0, 0], [-0.5, 0.866025, 0], [-0.5, -0.866025, 0]], ax = [[0, 0, 1], [0, 0, -1]];
    if (lone === 0) return [...eq, ...ax];
    if (lone === 1) return [eq[0], eq[1], ...ax, eq[2]];
    if (lone === 2) return [ax[0], eq[0], ax[1], eq[1], eq[2]];
    return [...ax, ...eq];
  }
  if (total === 2) return [[1, 0, 0], [-1, 0, 0]];
  if (total === 3) {
    const tri = [[1, 0, 0], [-0.5, 0.866025, 0], [-0.5, -0.866025, 0]];
    if (lone !== 1) return tri;
    const h = (119 / 2) * (Math.PI / 180); // a bent pair at about 119 degrees, the lone pair opposite
    return [[Math.sin(h), -Math.cos(h), 0], [-Math.sin(h), -Math.cos(h), 0], [0, 1, 0]];
  }
  if (lone === 1) return [...pyramid(107, 3), [0, 0, 1]];
  if (lone === 2) {
    const h = (104.5 / 2) * (Math.PI / 180);
    return [[Math.sin(h), 0, -Math.cos(h)], [-Math.sin(h), 0, -Math.cos(h)], [0, 0.8, 0.6], [0, -0.8, 0.6]];
  }
  if (lone === 3) return [[0, 0, -1], ...pyramid(109.5, 3).map(([x, y, z]) => [x, y, -z])];
  return [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]].map(unit);
}
/** The rotation taking unit vector u onto unit vector v, as a function on vectors (Rodrigues). */
function rotator(u, v) {
  const c = u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  if (c > 0.999999) return w => w;
  if (c < -0.999999) { const ax = Math.abs(u[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]; const k = unit([u[1] * ax[2] - u[2] * ax[1], u[2] * ax[0] - u[0] * ax[2], u[0] * ax[1] - u[1] * ax[0]]); return w => { const d = 2 * (k[0] * w[0] + k[1] * w[1] + k[2] * w[2]); return [d * k[0] - w[0], d * k[1] - w[1], d * k[2] - w[2]]; }; }
  const k = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], s = Math.hypot(...k), n = k.map(x => x / s);
  return w => {
    const cr = [n[1] * w[2] - n[2] * w[1], n[2] * w[0] - n[0] * w[2], n[0] * w[1] - n[1] * w[0]], d = n[0] * w[0] + n[1] * w[1] + n[2] * w[2];
    return [0, 1, 2].map(i => w[i] * c + cr[i] * s + n[i] * d * (1 - c));
  };
}

/**
 * A 3D shape for a finished molecule: { [id]: [x, y, z] }, centred. Each atom's bonded neighbours and lone pairs point
 * in the ideal directions above (the electron pairs around an atom push as far apart as they can), starting from the
 * atom with the most bonds and walking out along the bonds; bonds to hydrogen are shorter. The same molecule always gets
 * the same shape. A molecule with a ring is then eased into place (relax, below), so a benzene ring lies flat.
 */
export function shape3d(build, ids) {
  const set = ids || build.atoms.map(a => a.id);
  const el = id => build.atoms.find(a => a.id === id).el;
  const bonds = build.bonds.filter(b => set.includes(b.a) && set.includes(b.b));
  const near = id => bonds.filter(b => b.a === id || b.b === id).map(b => ({ id: b.a === id ? b.b : b.a, order: b.order }));
  const len = (a, b, order) => (el(a) === 'H' || el(b) === 'H' ? 1.15 : 1.55) - (order - 1) * 0.1;
  const root = [...set].sort((a, b) => near(b).length - near(a).length || a - b)[0];
  const P = { [root]: [0, 0, 0] }, from = { [root]: null };
  const queue = [root];
  while (queue.length) {
    const c = queue.shift();
    const kids = near(c).filter(n => !(n.id in P));
    const total = near(c).length + lonePairs(build, c);
    let dirs = directions(total, lonePairs(build, c));
    if (from[c] != null) {
      // the first ideal direction points back at the atom we came from
      const back = unit([0, 1, 2].map(k => P[from[c]][k] - P[c][k]));
      const rot = rotator(unit(dirs[0]), back);
      dirs = dirs.map(d => rot(unit(d))).slice(1);
    }
    kids.forEach((n, i) => {
      const d = unit(dirs[i] || [1, 0, 0]);
      P[n.id] = [0, 1, 2].map(k => P[c][k] + d[k] * len(c, n.id, n.order));
      from[n.id] = c; queue.push(n.id);
    });
  }
  for (const id of set) if (!(id in P)) P[id] = [0, 0, 0];
  if (bonds.length >= set.length) relax(P, set, bonds, near, len, c => lonePairs(build, c));
  const mid = [0, 1, 2].map(k => set.reduce((s, id) => s + P[id][k], 0) / set.length);
  for (const id of set) P[id] = P[id].map((x, k) => x - mid[k]);
  return P;
}

/** The angle at atom c between atoms a and b in a shape, in degrees (for the tests and the "bond angle" readout). */
export function angleAt(P, c, a, b) {
  const u = [0, 1, 2].map(k => P[a][k] - P[c][k]), v = [0, 1, 2].map(k => P[b][k] - P[c][k]);
  const dot = u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  return (Math.acos(Math.max(-1, Math.min(1, dot / (Math.hypot(...u) * Math.hypot(...v))))) * 180) / Math.PI;
}

// The ideal angle at an atom with this many bonded atoms and lone pairs around it (degrees).
const idealAngle = (bonded, lone) => (bonded + lone <= 2 ? 180 : bonded + lone === 3 ? 120 : lone === 1 ? 107 : lone === 2 ? 104.5 : 109.5);

/**
 * Eases a ring molecule's shape: each bond pulls to its length, each pair of neighbours of one atom to the distance that
 * makes the ideal angle there, and atoms further apart push off when closer than 2. A small ring can't have its ideal
 * angles (cyclopropane's are 60 degrees); it settles as near as it can, as the real one does.
 */
const ITER = 1500, STEP = 0.25; // settles every ring in LIBRARY (tests check benzene lies flat)
function relax(P, set, bonds, near, len, lone) {
  const want = [];
  for (const b of bonds) want.push([b.a, b.b, len(b.a, b.b, b.order)]);
  const close = new Set(bonds.map(b => `${Math.min(b.a, b.b)}-${Math.max(b.a, b.b)}`));
  for (const c of set) {
    const n = near(c), th = (idealAngle(n.length, lone(c)) * Math.PI) / 180;
    for (let i = 0; i < n.length; i++) for (let j = i + 1; j < n.length; j++) {
      if (bonds.some(b => (b.a === n[i].id && b.b === n[j].id) || (b.a === n[j].id && b.b === n[i].id))) continue; // a 3-ring
      const p = len(c, n[i].id, n[i].order), q = len(c, n[j].id, n[j].order);
      want.push([n[i].id, n[j].id, Math.sqrt(p * p + q * q - 2 * p * q * Math.cos(th)), 0.5]);
      close.add(`${Math.min(n[i].id, n[j].id)}-${Math.max(n[i].id, n[j].id)}`);
    }
  }
  const ids = [...set];
  const flat = ids.filter(c => near(c).length === 3 && lone(c) === 0);
  // Start untangled: the heavier atoms round a circle in the order they were added (a ring's atoms come one after
  // another, so its polygon starts the right way round), each hydrogen just outside the atom it's on.
  const heavy = ids.filter(id => near(id).length > 1).sort((a, b) => a - b), R = 0.45 * heavy.length + 1;
  heavy.forEach((id, k) => { const t = (2 * Math.PI * k) / heavy.length; P[id] = [R * Math.cos(t), R * Math.sin(t), 0]; });
  ids.filter(id => near(id).length <= 1).forEach((id, k) => {
    const host = near(id)[0] ? P[near(id)[0].id] : [0, 0, 0], l = Math.hypot(host[0], host[1]) || 1, t = 0.6 * Math.sin(k * 2.3);
    P[id] = [host[0] + (1.1 * (host[0] * Math.cos(t) - host[1] * Math.sin(t))) / l, host[1] + (1.1 * (host[0] * Math.sin(t) + host[1] * Math.cos(t))) / l, 0];
  });
  for (let it = 0; it < 2 * ITER; it++) {
    const flatPhase = it < ITER; // first settle it flat (a flat ring starts right), then let it go 3D
    const move = Object.fromEntries(ids.map(id => [id, [0, 0, 0]]));
    const pull = (a, b, target, w) => {
      const v = [0, 1, 2].map(k => P[b][k] - P[a][k]), d = Math.hypot(...v) || 1e-6, f = (w * (d - target)) / d / 2;
      for (let k = 0; k < 3; k++) { move[a][k] += f * v[k]; move[b][k] -= f * v[k]; }
    };
    for (const [a, b, t, w = 1] of want) pull(a, b, t, w);
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
      const a = ids[i], b = ids[j];
      if (close.has(`${Math.min(a, b)}-${Math.max(a, b)}`)) continue;
      const d = Math.hypot(...[0, 1, 2].map(k => P[b][k] - P[a][k]));
      if (d < 2) pull(a, b, 2, 0.3);
    }
    // an atom with three neighbours and no lone pair lies flat among them (so a benzene ring is flat)
    for (const c of flat) {
      const [a, b, d] = near(c).map(x => P[x.id]);
      const u = [0, 1, 2].map(k => b[k] - a[k]), v = [0, 1, 2].map(k => d[k] - a[k]);
      const nv = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...nv) || 1e-6;
      const h = [0, 1, 2].reduce((sum, k) => sum + (P[c][k] - a[k]) * nv[k], 0) / l;
      for (let k = 0; k < 3; k++) {
        move[c][k] -= 1 * h * nv[k] / l;
        for (const x of near(c)) move[x.id][k] += (1 * h * nv[k]) / l / 3;
      }
    }
    for (const id of ids) for (let k = 0; k < 3; k++) P[id][k] += STEP * move[id][k];
    if (flatPhase) for (const id of ids) P[id][2] = it === ITER - 1 ? 0.3 * Math.sin(id * 2.9) : 0;
  }
}
