package ru.vergin42.sport;
import android.content.*;
import android.database.*;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.*;
/** The installer can only read the verified package for which it was granted a URI. */
public final class UpdateFile extends ContentProvider {
    public boolean onCreate(){return true;}
    private File file(Uri u){if(!"/update.apk".equals(u.getPath()))throw new IllegalArgumentException();return new File(getContext().getCacheDir(),"virgin42-update.apk");}
    public String getType(Uri u){file(u);return "application/vnd.android.package-archive";}
    public ParcelFileDescriptor openFile(Uri u,String m)throws FileNotFoundException{if(!"r".equals(m))throw new FileNotFoundException();return ParcelFileDescriptor.open(file(u),ParcelFileDescriptor.MODE_READ_ONLY);}
    public Cursor query(Uri u,String[] fields,String s,String[] a,String sort){File f=file(u);String[] cols=fields==null?new String[]{OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE}:fields;
        MatrixCursor c=new MatrixCursor(cols);Object[] row=new Object[cols.length];for(int i=0;i<cols.length;i++){if(OpenableColumns.DISPLAY_NAME.equals(cols[i]))row[i]="MasterRunning.apk";if(OpenableColumns.SIZE.equals(cols[i]))row[i]=f.length();}c.addRow(row);return c;}
    public Uri insert(Uri u,ContentValues v){throw new UnsupportedOperationException();}
    public int update(Uri u,ContentValues v,String s,String[] a){throw new UnsupportedOperationException();}
    public int delete(Uri u,String s,String[] a){throw new UnsupportedOperationException();}
}
