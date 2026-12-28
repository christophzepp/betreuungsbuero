package buero;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageTypeSpecifier;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.metadata.IIOMetadata;
import javax.imageio.metadata.IIOMetadataNode;
import javax.imageio.stream.MemoryCacheImageOutputStream;
import org.kapott.hbci.manager.FlickerRenderer;
import static buero.Main.fail;

/** Builds the five optical chipTAN bars from the already encoded HHD callback.
 * Only the authenticated challenge page may expose this, behind the user's opt-in.
 */
final class OpticalTan {
    private OpticalTan() {}

    static byte[] encode(String code) throws IOException {
        if (code.length()<4 || code.length()>512 || (code.length()&1)!=0 || !code.matches("[0-9a-fA-F]+")
            || Integer.parseInt(code.substring(0,2),16)!=code.length()/2-1) throw fail("unsupported");

        // Match HBCI4Java's FlickerRenderer without waiting in real time. Sync
        // bytes 0F FF, low nibble first, one high and one low clock per nibble.
        String stream="0FFF"+code;
        ByteArrayOutputStream bytes=new ByteArrayOutputStream();
        ImageWriter writer=ImageIO.getImageWritersByFormatName("gif").next();
        try (var output=new MemoryCacheImageOutputStream(bytes)) {
            writer.setOutput(output);
            var param=writer.getDefaultWriteParam();
            param.setProgressiveMode(ImageWriteParam.MODE_DISABLED);
            writer.prepareWriteSequence(null);
            var frames=new BufferedImage[32];
            for (int i=0;i<stream.length();i++) {
                int nibble=Character.digit(stream.charAt(i^1),16);
                for (int clock=1;clock>=0;clock--) {
                    int bits=(nibble<<1)|clock;
                    if (frames[bits]==null) frames[bits]=bars(bits);
                    BufferedImage image=frames[bits];
                    IIOMetadata settings=metadata(writer,param,image,i==0 && clock==1);
                    writer.writeToSequence(new IIOImage(image,null,settings),param);
                }
            }
            writer.endWriteSequence();
        } finally {
            writer.dispose();
        }
        return bytes.toByteArray();
    }

    private static BufferedImage bars(int bits) {
        BufferedImage frame=new BufferedImage(100,40,BufferedImage.TYPE_BYTE_BINARY);
        var raster=frame.getRaster();
        for (int i=0;i<5;i++) {
            int center=10+i*20;
            // Permanent alignment marks over the outer sensors.
            if (i==0 || i==4) {
                for (int y=1;y<=8;y++)
                    for (int x=center-8+y;x<=center+8-y;x++) raster.setSample(x,y,0,1);
            }
            if ((bits&(1<<i))!=0) {
                for (int y=10;y<39;y++)
                    for (int x=center-8;x<center+8;x++) raster.setSample(x,y,0,1);
            }
        }
        return frame;
    }

    private static IIOMetadata metadata(ImageWriter writer,ImageWriteParam param,BufferedImage frame,boolean first)
        throws IOException {
        var settings=writer.getDefaultImageMetadata(ImageTypeSpecifier.createFromRenderedImage(frame),param);
        String format=settings.getNativeMetadataFormatName();
        var tree=(IIOMetadataNode)settings.getAsTree(format);
        var control=(IIOMetadataNode)tree.getElementsByTagName("GraphicControlExtension").item(0);
        control.setAttribute("delayTime",Integer.toString(100/FlickerRenderer.FREQUENCY_DEFAULT));
        if (first) {
            var apps=new IIOMetadataNode("ApplicationExtensions");
            var loop=new IIOMetadataNode("ApplicationExtension");
            loop.setAttribute("applicationID","NETSCAPE");
            loop.setAttribute("authenticationCode","2.0");
            loop.setUserObject(new byte[]{1,0,0});
            apps.appendChild(loop);
            tree.appendChild(apps);
        }
        settings.setFromTree(format,tree);
        return settings;
    }
}
